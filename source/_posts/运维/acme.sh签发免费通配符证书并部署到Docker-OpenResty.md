---
title: 用 acme.sh 和阿里云 DNS 给 Docker 里的 Nginx 配 HTTPS 和自动续期
date: 2026-11-06
categories:
  - 运维
tags:
  - acme.sh
  - SSL
  - Nginx
  - Docker
  - 阿里云
description: 以一个 Next.js 和 Go 写的英语语法练习站为例，从创建阿里云 RAM 用户、签发证书，到 Docker Compose 挂载证书、Nginx 自动重载，再排查切到 HTTPS 后的接口 403。
---

给英语语法练习站配 HTTPS 时，证书已经签到了 `~/.acme.sh/` 里。接下来有个问题，Nginx 跑在 Docker 里，前端每次发布还会换容器。直接把 `ssl_certificate` 改成刚签出来的文件路径，容器能读到吗？下次自动续期又怎么办？

我把证书留在宿主机上，给 Nginx 只读挂载一个目录。这样发布前端时不用带上私钥，续期时也不用重新构建镜像。

下面沿用这个项目的部署方式。域名用 `learn.example.com` 代替，目录、镜像名、内部地址和测试接口都换成了示例值。照着操作时，先换成自己的配置。

## 1. 证书放在哪里

浏览器访问 `https://learn.example.com`，Nginx 处理 HTTPS，把页面和 `/api/` 请求都交给 Next.js。页面由 Next.js 渲染，接口请求再转给 Go。浏览器只跟一个域名打交道。

| 在哪里 | 做什么 | 能看到哪些文件 |
| --- | --- | --- |
| GitHub Actions | 构建 Next.js 和 Nginx 镜像 | 站点配置模板，测试时临时生成的自签名证书 |
| 宿主机 | 运行 `acme.sh`，签发、安装和续期 | 账户配置和签发产物放在 `~/.acme.sh/`，用 `--install-cert` 把证书链和私钥写到 `/srv/example/nginx/cert/` |
| Nginx 容器 | 接收 HTTPS 请求 | 只读挂载的 `/etc/nginx/cert/`，里面有 `fullchain.pem` 和 `privkey.pem` |

先把 `learn.example.com` 解析到服务器。访问站点要放行 TCP 443，做 HTTP 跳转还要放行 80。DNS-01 验证查的是 TXT 记录，所以**可以先签证书，再启动 Nginx**。

## 2. 在宿主机安装 `acme.sh`

下面用 Bash。安装、签发、续期都用同一个 Linux 用户，先确认这个用户能运行 `docker compose`，机器上也有可用的 cron 服务。

```bash
git clone https://github.com/acmesh-official/acme.sh.git
(cd acme.sh && ./acme.sh --install -m you@example.com)
ACME="$HOME/.acme.sh/acme.sh"
"$ACME" --version
crontab -l | grep acme
```

把邮箱换成自己的。GitHub 拉不下来，可以用作者的 [Gitee 镜像](https://gitee.com/neilpang/acme.sh)。后面的命令都在同一个终端里执行。已经签好证书的，可以从第 7 节开始。

## 3. 注册 ZeroSSL 账户

我用的是 ZeroSSL。用邮箱注册时，`acme.sh` 可以自动申请外部账户绑定（EAB）凭证。

```bash
"$ACME" --register-account -m you@example.com --server zerossl
"$ACME" --set-default-ca --server zerossl
```

如果已经在 ZeroSSL 后台的 **Developer** → **EAB Credentials for ACME Clients** 生成过凭证，想关联到那个账户，用下面这组命令替代上面那组。用 `read` 输入凭证，避免把密钥直接写进命令历史。

```bash
read -rsp 'EAB KID: ' EAB_KID && echo
read -rsp 'EAB HMAC Key: ' EAB_HMAC && echo
"$ACME" --register-account --server zerossl \
  --eab-kid "$EAB_KID" --eab-hmac-key "$EAB_HMAC"
unset EAB_KID EAB_HMAC
"$ACME" --set-default-ca --server zerossl
```

## 4. 阿里云：先准备一个只懂 DNS 的 RAM 子账号

ZeroSSL 的 EAB 凭证用来绑定账户。到了域名验证这一步，`acme.sh` 还得用阿里云的 AccessKey 添加一条 TXT 记录，验证完再清理掉。这里有三个地方容易填混。

| 填在哪里 | 这个站点填什么 |
| --- | --- |
| 签证书时的 `-d` | `learn.example.com` |
| RAM 策略里的域名 | `example.com`，也就是云解析 DNS 控制台里托管的解析区 |
| 验证时的 TXT 记录全名 | `_acme-challenge.learn.example.com`，由脚本自动添加 |

如果子域名单独做了 NS 委派，按实际托管该记录的解析区授权。

别把主账号的 AccessKey 放到服务器上。给 `acme.sh` 单独建一个 RAM 用户，授权范围限定到要用的解析区。

### 4.1 创建 RAM 用户，保存 AccessKey

1. 用管理 `example.com` 解析的阿里云主账号或有 RAM 管理权限的账号，登录 [RAM 控制台](https://ram.console.aliyun.com/)。
2. 左侧点 **身份管理** → **用户** → **创建用户**。登录名称填 `acme-dns`，显示名称可以填「证书自动续期」，方便以后认出来。
3. 在「访问方式」里只勾选 **使用永久 AccessKey 访问**。旧教程里说的「编程访问」就是这一项。脚本只需要调 API，「控制台访问」留空。
4. 勾选「我确认必须创建 AccessKey」，点「确定」，按页面提示完成安全验证。

先别关结果页。**AccessKey Secret 只在创建时显示一次**，把下面两项一起保存到密码管理器里，第 5 节要用。

| 阿里云返回的字段 | 对应的环境变量 |
| --- | --- |
| AccessKey ID | `Ali_Key` |
| AccessKey Secret | `Ali_Secret` |

如果用户已经建好了，但当时没创建密钥，点进 `acme-dns` → **凭证管理** → **AccessKey** → **创建 AccessKey** 就行。关掉页面后没保存 Secret，也得在这里重新创建一对。确认新密钥可用后，记得停用旧密钥。密钥和下载的 CSV 文件都不要提交到 Git。

### 4.2 只授权一个域名

刚建好的 RAM 用户默认没有权限。直接给它 `AliyunDNSFullAccess` 虽然省事，账号下其他域名的解析也能跟着改。这里用一条自定义策略，把范围缩到 `example.com`。

先记下 **解析区所属的阿里云主账号 ID**。用主账号登录后，鼠标移到右上角头像上就能看到。用这里的数字，别填 RAM 用户 ID 或刚才的 AccessKey ID。

在 RAM 控制台左侧点 **权限管理** → **权限策略** → **创建权限策略** → **脚本编辑**。把下面的 JSON 粘进去，替换两处内容。

- `YOUR_ACCOUNT_ID` 换成刚才记下的主账号 ID。
- `example.com` 换成你在云解析 DNS 里管理的域名。即使要签的是 `*.example.com`，这里也填 `example.com`，不带星号。

```json
{
  "Version": "1",
  "Statement": [
    {
      "Effect": "Allow",
      "Action": [
        "alidns:DescribeDomainRecords",
        "alidns:AddDomainRecord",
        "alidns:DeleteDomainRecord"
      ],
      "Resource": "acs:alidns:*:YOUR_ACCOUNT_ID:domain/example.com"
    }
  ]
}
```

点「确定」，策略名称填 `AcmeDnsExampleCom`，保存。

这三个操作对应 [dns_ali.sh](https://github.com/acmesh-official/acme.sh/blob/master/dnsapi/dns_ali.sh) 里的查询、添加和删除解析记录。要注意，阿里云的[授权粒度是域名](https://help.aliyun.com/zh/dns/alibaba-cloud-dns-custom-permission-policy-reference-dns)。即使只给 `learn.example.com` 签证书，这对密钥也能增删 `example.com` 下的其他记录，包括官网的 A 记录。

### 4.3 把策略授给刚才的用户

**保存策略后还差一步。** 回到 **身份管理** → **用户**，找到 `acme-dns`，点右侧的「新增授权」。

1. 资源范围选「账号级别」，授权主体确认是 `acme-dns`。具体能操作哪个域名，已经在上面那行 `Resource` 里限定了。
2. 切到「自定义策略」，搜索并勾选 `AcmeDnsExampleCom`。如果搜不到，先看看是不是还停在「系统策略」里。
3. 点「确认新增授权」。回到用户列表，点进 `acme-dns` → **权限管理**，在「个人权限」里确认能看到这条策略。

如果第 5 节提示没有权限，先核对这个用户绑定的策略，再检查 `Resource` 里的主账号 ID 和域名。不用为了排错给子账号加管理员权限。

## 5. 签发单域名或通配符证书（DNS-01）

页面和接口都用 `learn.example.com`，路径里的 `/api/` 不影响证书。

先输入刚才保存的两项凭证。下面两种签发方式选一种就行。

```bash
read -rsp 'AccessKey ID: ' Ali_Key && echo
read -rsp 'AccessKey Secret: ' Ali_Secret && echo
export Ali_Key Ali_Secret
```

**单域名证书**就够这个练习站用了。

```bash
CERT_NAME=learn.example.com
"$ACME" --issue --dns dns_ali --keylength ec-256 -d "$CERT_NAME"
```

如果要给多个一级子域名签证书，比如 `learn.example.com` 和 `blog.example.com`，可以改用下面这一组。`*.example.com` 覆盖这两个子域名，根域名 `example.com` 要单独加上。星号用单引号包住，免得被 Shell 展开。

```bash
CERT_NAME=example.com
"$ACME" --issue --dns dns_ali --keylength ec-256 \
  -d "$CERT_NAME" -d '*.example.com'
```

安装和续期时用第一个 `-d` 的值。选了通配符方案，浏览器访问的仍然是 `learn.example.com`，但 `CERT_NAME` 要一直用 `example.com`。

```bash
unset Ali_Key Ali_Secret
"$ACME" --list
```

`dns_ali` 会把凭证保存到 `~/.acme.sh/account.conf` 供续期使用。`unset` 只清掉当前终端的变量。保护好这个目录，不要把它挂进容器，也不要把文件内容贴到排错日志里。

## 6. 添加 TXT 记录时提示找不到域名

我之前照着[另一篇教程](https://dd.djgo.cc/linux/ssl.html)填了 `--dns dns_namesilo`，签发时就卡在了这里。

```text
Unable to find domain specified.
Error adding TXT record to domain: _acme-challenge.learn.example.com
```

先查域名由谁负责解析。

```bash
dig NS example.com +short
```

域名可以在一家注册，在另一家做解析。这个例子用的是阿里云解析，所以选 `--dns dns_ali`，插件读取 `Ali_Key` 和 `Ali_Secret`。单改环境变量、命令里还留着 `dns_namesilo`，调用的依然是 NameSilo 的 API。

还有一种情况，TXT 验证成功了，浏览器却打不开网站。可以再查一下 `dig A learn.example.com +short`。能添加 TXT 记录，只能证明你有权管理解析，访问网站还得靠正确的 A 或 AAAA 记录。

## 7. 首次部署，先把证书装到宿主机

单域名签发成功后，`~/.acme.sh/learn.example.com_ecc/` 里会有 `fullchain.cer` 和 `learn.example.com.key`。下面沿用第 5 节的 `CERT_NAME`。如果直接跳到这里，默认按单域名安装。签了通配符证书的，先执行 `CERT_NAME=example.com`。

```bash
ACME="$HOME/.acme.sh/acme.sh"
CERT_NAME="${CERT_NAME:-learn.example.com}"
CERT_DIR=/srv/example/nginx/cert
```

首次部署时，Nginx 容器还没启动。先准备一个专门的目录，只把证书链和私钥装进去。下面按官方 Nginx 镜像默认的主进程权限来配。如果用了非 root 容器，记得给对应用户授予目录的访问权和私钥的读取权。

```bash
sudo install -d -m 700 -o "$(id -u)" -g "$(id -g)" "$CERT_DIR"

"$ACME" --install-cert -d "$CERT_NAME" --ecc \
  --key-file "$CERT_DIR/privkey.pem" \
  --fullchain-file "$CERT_DIR/fullchain.pem"

test -s "$CERT_DIR/privkey.pem" && test -s "$CERT_DIR/fullchain.pem" &&
  openssl x509 -in "$CERT_DIR/fullchain.pem" -noout -dates -ext subjectAltName
```

确认命令成功、有效期正常，`subjectAltName` 里有 `learn.example.com` 或能覆盖它的 `*.example.com`，再继续往下走。`--ecc` 对应前面签发时的 `ec-256`。

我之前给证书链的文件名多写了一个 `.key`，Nginx 就一直找不到文件。排查时先看两个文件有没有内容，再看第 8 节挂载目录两端的文件名。遇到 `Permission denied`，检查签发用户能否写入目标目录，别直接给 `acme.sh` 加 `sudo`，换了用户可能连原来的证书都找不到。

这里先不加 `--reloadcmd`，因为安装证书时会立即执行它。等容器启动后，再按第 9 节把重载命令保存下来。**已经挂好目录且 Nginx 正在运行，可以直接用第 9 节的安装命令**，同时设置好两个文件路径和重载命令。

## 8. Docker Compose 怎么把证书交给 Nginx

### 8.1 镜像只带站点模板

我的前端仓库里有个独立的 `nginx/` 目录，放 `Dockerfile` 和 `site.conf`。GitHub Actions 用这个目录作为构建上下文，正式证书一直留在服务器上。

```dockerfile
FROM nginx:stable-alpine
ENV NGINX_ENVSUBST_FILTER=^SITE_
RUN rm -f /etc/nginx/conf.d/default.conf
COPY site.conf /etc/nginx/templates/site.conf.template
```

为什么要多绕一步用模板？因为 Compose 把宿主机的 `conf.d/` 挂进了容器，直接复制到镜像 `/etc/nginx/conf.d/` 的文件会被挂载目录遮住。官方镜像启动时会在挂载完成后把模板写成 `/etc/nginx/conf.d/site.conf`。改配置要改仓库里的模板，手动改生成的文件，下次启动就被覆盖了。

下面是 `nginx/site.conf` 中和 HTTPS、反向代理有关的部分。HTTP 请求用 308 跳转，`$request_uri` 保留原来的路径和查询参数。

```nginx
resolver 127.0.0.11 valid=10s ipv6=off;

server {
    listen 80;
    server_name learn.example.com;
    return 308 https://learn.example.com$request_uri;
}

server {
    listen 443 ssl;
    server_name learn.example.com;
    ssl_certificate     /etc/nginx/cert/fullchain.pem;
    ssl_certificate_key /etc/nginx/cert/privkey.pem;
    ssl_protocols TLSv1.2 TLSv1.3;

    location / {
        set $nextjs web:3000;
        proxy_pass http://$nextjs;
        proxy_http_version 1.1;
        proxy_set_header Connection "";
        proxy_set_header Host $http_host;
        proxy_set_header X-Real-IP $remote_addr;
        proxy_set_header X-Forwarded-For $remote_addr;
        proxy_set_header X-Forwarded-Host $http_host;
        proxy_set_header X-Forwarded-Proto $scheme;
        proxy_buffering off;
    }
}
```

`127.0.0.11` 是 Docker 在自定义网络里的内置 DNS。`web` 容器替换后地址可能会变，所以让 Nginx 按服务名重新解析。模板里只替换 `SITE_` 开头的环境变量，保留 `$scheme`、`$request_uri` 这些 Nginx 变量。

### 8.2 每个站点单独挂载目录

同一台机器上跑多个站点时，直接共用一个 `conf.d/` 会把其他站点的配置也加载进来。我给练习站单独留了一套目录。`cert/` 整个目录只读挂载，宿主机更新证书后，容器能读到新文件。

下面是简化后的 `compose.production.yaml`。假设两个镜像都已导入服务器，Go 服务已在共享网络 `demo-shared` 中运行，网络别名是 `api`。前端和后端分开部署，只有 Next.js 需要同时接入两个网络。

```yaml
name: learn-demo
services:
  nginx:
    image: demo-nginx:production
    ports:
      - "80:80"
      - "443:443"
    volumes:
      - /srv/example/nginx/conf.d:/etc/nginx/conf.d
      - /srv/example/nginx/logs:/var/log/nginx
      - /srv/example/nginx/cache:/var/cache/nginx
      - /srv/example/nginx/cert:/etc/nginx/cert:ro
    depends_on:
      - web
    restart: unless-stopped

  web:
    image: demo-web:production
    environment:
      HOSTNAME: "0.0.0.0"
      PORT: "3000"
      GO_API_URL: http://api:9000
    networks: [default, shared]
    restart: unless-stopped

networks:
  shared:
    external: true
    name: demo-shared
```

实际发布时，GitHub Actions 先用临时自签名证书检查镜像，再把两个镜像打包，连同 Compose 文件传到服务器。服务器导入镜像后，用正式挂载目录再跑一次 `nginx -t`。这一步也会检查证书和私钥能不能读、能不能配对。

```bash
cd /srv/example/web
docker compose -f compose.production.yaml config --quiet &&
  docker compose -f compose.production.yaml run --rm --no-deps -T nginx nginx -t &&
  docker compose -f compose.production.yaml up -d --no-build --pull never --wait web nginx
```

这份简化配置省略了项目里的健康检查，容器启动后还要按第 10 节请求一次实际接口。

## 9. 续期后自动重载 Nginx

容器启动后，再执行一次 `--install-cert`。这次加上 `--reloadcmd`，让它先检查配置，检查通过再重载。这里用 Compose 服务名 `nginx`，前端下次发布换掉容器，命令仍然能找到它。

```bash
"$ACME" --install-cert -d "$CERT_NAME" --ecc \
  --key-file "$CERT_DIR/privkey.pem" \
  --fullchain-file "$CERT_DIR/fullchain.pem" \
  --reloadcmd 'cd /srv/example/web && docker compose -f compose.production.yaml exec -T nginx nginx -t && docker compose -f compose.production.yaml exec -T nginx nginx -s reload'
```

这次只会安装已有的证书并执行重载，不会再向 CA 申请一张。看到 `nginx -t` 检查通过、重载成功，接下来还要确认浏览器拿到的是哪张证书。

这里有两个容易漏的细节。定时任务执行时工作目录可能和手动执行时不同，所以先 `cd` 到 Compose 文件所在的绝对路径。`exec -T` 关闭了终端分配，适合在 cron 里运行。运行续期任务的用户也得有权限执行这些 Docker 命令。

## 10. 验证 HTTPS 和接口转发

先从外部看 HTTP 请求有没有带着原路径跳到 HTTPS。

```bash
curl -sSI 'http://learn.example.com/lesson?check=1'
```

预期状态码是 `308`，`Location` 是 `https://learn.example.com/lesson?check=1`。再看实际返回的证书。

```bash
openssl s_client -connect learn.example.com:443 \
  -servername learn.example.com </dev/null 2>/dev/null |
  openssl x509 -noout -issuer -dates -ext subjectAltName
```

服务器上也可以绕开公网 DNS，直接请求本机 Nginx。`--resolve` 只改变连接地址，证书校验和请求里的域名仍然是 `learn.example.com`。把 `/api/health` 换成一个经过 Next.js 转发到 Go、无需登录且正常会返回 200 的接口。

```bash
curl -sS --noproxy '*' --resolve learn.example.com:443:127.0.0.1 \
  -H 'Origin: https://learn.example.com' \
  -w '\nHTTP %{http_code}\n' https://learn.example.com/api/health
```

这个站点切换到 HTTPS 时，页面能打开，接口却返回了 403。如果响应里有 `Request origin is not allowed.`，先看浏览器请求头里的 `Origin`。换成 HTTPS 后，浏览器发的是 `https://learn.example.com`。Next.js 把这个头转给 Go，Go 会拿它跟允许的来源逐一比较。

打开后端的 `.env`，看 `APP_URL` 有没有停留在原来的 HTTP 地址。换成示例域名后，我会这样配。

```dotenv
APP_URL=https://learn.example.com
COOKIE_SECURE=true
```

`APP_URL` 填浏览器实际访问的来源，包含协议，不带路径和末尾斜杠。`COOKIE_SECURE` 控制浏览器是否只通过 HTTPS 发送 Cookie。改完配置后，在**后端的 Compose 目录**更新 API 容器，再带着 `Origin` 测一次。

```bash
docker compose -f compose.production.yaml up -d --no-deps --no-build --pull never --wait api
```

如果 403 的响应内容不一样，先确认请求在哪一层被拒绝。单凭状态码判断不了是不是来源校验的问题。

## 11. 后面每次发布都要重新签吗？

不用。发布应用时，镜像换了，挂载的证书目录还在。证书续期时，`acme.sh` 更新同一个目录里的两个文件，再执行第 9 节保存的命令。单独换证书也不用重启 Next.js 或 Go。

平时可以看一下定时任务和证书列表。

```bash
crontab -l | grep acme
"$ACME" --list
```

想手动检查续期，可以执行 `"$ACME" --renew -d "$CERT_NAME" --ecc`。还没到续期时间时，命令可能会跳过。只想测试重载就再跑一次第 9 节的安装命令，不必反复用 `--force` 申请新证书。

如果续期后浏览器还在用旧证书，可以先对比宿主机文件和第 10 节返回的有效期。文件已经更新，就检查重载命令里的目录和服务名，再到容器里跑 `nginx -t`。文件也没更新，就回头检查定时任务、DNS 授权和安装目录的写权限。

## 参考资料

- [阿里云 RAM 用户创建流程](https://help.aliyun.com/zh/ram/user-guide/create-a-ram-user)
- [阿里云解析 DNS 自定义权限策略示例](https://help.aliyun.com/zh/dns/alibaba-cloud-dns-custom-permission-policy-reference-dns)
- [acme.sh 的签发、安装和续期说明](https://github.com/acmesh-official/acme.sh)
- [Docker Compose 的 exec 命令](https://docs.docker.com/reference/cli/docker/compose/exec/)
- [Nginx 配置检查与重载](https://nginx.org/en/docs/switches.html)
