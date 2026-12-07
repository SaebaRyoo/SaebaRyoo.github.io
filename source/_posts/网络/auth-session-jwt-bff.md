---
title: 图解登录态：Session、JWT、双 Token 与 BFF 怎么选
date: 2026-12-07
categories:
  - 网络
tags:
  - 身份认证
  - Session
  - JWT
  - Web安全
description: 从登录状态的位置和撤销生效时间出发，用七张 Excalidraw 图梳理 Session、JWT、双 Token、BFF 和网关令牌兑换的取舍。
---

这篇笔记源于减瓦的[《被吹上天的 JWT，为什么主流网站一个都不用》](https://juejin.cn/post/7684261460002701338)。原文提醒：浏览器登录态要考虑退出、封禁和权限变更，单靠 JWT 验签不能解决这些问题。

下面保留这个选型思路，结合规范补充各方案的流程和边界。原文对网站实现的推断不作为这里的选型依据。

<!-- more -->

## 先分清四个概念

| 概念 | 解决的问题 | 例子 |
| --- | --- | --- |
| Cookie | 浏览器怎样保存、按规则携带数据 | 请求中的 `Cookie` 头 |
| Session | 多次请求怎样关联到同一个会话 | `sessionId → 用户、会话过期时间` |
| token | 客户端拿什么凭证访问资源 | 随机字符串、JWT |
| JWT | 凭证中的声明怎样编码和保护 | 包含 `sub`、`aud`、`exp` 的签名令牌 |

它们可以组合使用：Cookie 能装 Session ID，也能装 JWT；随机 token 可以通过 `Authorization` 头传递，也能由 Cookie 携带。判断方案时，要同时看**凭证格式、携带方式、状态位置和校验规则**。

本文的 JWT 图采用常见的签名形式，即 JWS。它的内容采用 Base64URL 编码，拿到凭证的人通常能读出声明；JWT 也支持通过 JWE 加密，不能把“JWT”一概等同于明文内容。见 [RFC 7519](https://www.rfc-editor.org/rfc/rfc7519.html)。

## 方案一：Session + Cookie

![Session 与 Cookie 的登录、请求及撤销流程](/images/auth-session-jwt-bff/01-session-cookie.svg)

[查看 SVG 大图](/images/auth-session-jwt-bff/01-session-cookie.svg) · [下载 Excalidraw 源文件](/images/auth-session-jwt-bff/01-session-cookie.excalidraw)

登录成功后，服务端创建会话，把随机 Session ID 写进 Cookie。后续请求由浏览器按 Cookie 规则携带这个标识，应用查到对应会话后再处理业务。

会话可以保存在应用内存，也可以放到共享存储。图中画的是后者：请求落到应用 A 或 B，都读取同一份 Redis 会话。Spring Session 就提供了用 Redis 支撑 `HttpSession` 的方式，分布式部署并不要求改成 JWT。见 [Spring Session 官方文档](https://docs.spring.io/spring-session/reference/guides/boot-redis.html)。

这类方案便于集中管理设备会话和踢人下线，但 Redis 的可用性、超时和容量也成为系统的一部分。删除会话后，**下一次重新读取该状态的校验**会拒绝请求；如果应用还缓存了会话，撤销就要等缓存失效或收到失效通知。已经通过校验的请求也不会因此自动中断。

浏览器端的 Cookie 至少应认真配置 `Secure`、`HttpOnly`、`SameSite`，并在登录或权限级别变化时更新会话标识。会话还需要空闲超时和绝对超时，不能只依赖浏览器删除 Cookie。见 [OWASP Session Management](https://cheatsheetseries.owasp.org/cheatsheets/Session_Management_Cheat_Sheet.html)。

## 方案二：不透明 token + Redis

![随机 token 经 Authorization 头传递，由网关查询 Redis 状态](/images/auth-session-jwt-bff/02-opaque-token-redis.svg)

[查看 SVG 大图](/images/auth-session-jwt-bff/02-opaque-token-redis.svg) · [下载 Excalidraw 源文件](/images/auth-session-jwt-bff/02-opaque-token-redis.excalidraw)

这里的“不透明”是指客户端不需要解析 token 的业务含义。登录后拿到一个随机字符串，请求时通过 `Authorization: Bearer <token>` 发送；网关或应用根据这个字符串查到用户、有效期和授权范围。

它和上一种方案都可以用“凭证标识对应服务端状态”来理解。图中选择 Header 通道，便于说明 App 和多端 API 的调用方式；两种方案的通道也可以互换。

OAuth 的令牌内省提供了标准化的查询接口：资源服务向授权服务器询问 token 是否有效，以及相关授权信息。内省不限定 token 必须是不透明字符串，Redis 也不是必选存储。见 [RFC 7662](https://www.rfc-editor.org/rfc/rfc7662.html)。

自行实现随机 token 服务时，还需要负责安全随机数、过期、撤销、续期和多设备管理。浏览器使用 Header 也不会消除凭证存储问题：如果脚本能读取长期凭证，XSS 就可能把它带走。OWASP 明确建议不要把会话标识存进 `localStorage`。见 [HTML5 Security Cheat Sheet](https://cheatsheetseries.owasp.org/cheatsheets/HTML5_Security_Cheat_Sheet.html#local-storage)。

## 方案三：JWT 本地校验

![签发方签发 JWT，多个 API 使用公钥在本地校验](/images/auth-session-jwt-bff/03-jwt-local-validation.svg)

[查看 SVG 大图](/images/auth-session-jwt-bff/03-jwt-local-validation.svg) · [下载 Excalidraw 源文件](/images/auth-session-jwt-bff/03-jwt-local-validation.excalidraw)

签发方把用户标识、目标服务和过期时间等声明写进 JWT，再签名。图中采用非对称签名：私钥留在签发方，API 使用受信任的公钥校验，不必为每个请求查询会话中心。

这里省掉的是会话查询。业务数据和实时权限仍可能需要查库，公钥也需要安全分发、缓存和轮换。“本地校验”不代表整个系统没有状态。

校验器不能只判断签名是否正确。允许的算法、密钥来源、签发者 `iss`、目标受众 `aud`、有效期以及令牌用途，都需要按协议和应用要求检查，不能让 token 自己决定信任规则。见 [RFC 8725](https://www.rfc-editor.org/rfc/rfc8725.html)。

最需要提前约定的是撤销窗口。假设示例 JWT 有效期为五分钟，管理员在签发后第一分钟封禁用户；如果 API 只验签和检查时间，旧 JWT 仍可能被接受到过期。签名保护声明的完整性，不能自动反映签发之后发生的变化。

OAuth 本身允许自包含凭证与引用服务端状态的凭证，两者在撤销上的实现成本不同。短有效期和额外的在线校验都是处理办法。见 [RFC 7009 的实现说明](https://www.rfc-editor.org/rfc/rfc7009.html#section-3)。

## 方案四：JWT + 撤销表

![API 验证 JWT 后继续查询 Redis 撤销表，以拒绝已撤销的令牌](/images/auth-session-jwt-bff/04-jwt-revocation.svg)

[查看 SVG 大图](/images/auth-session-jwt-bff/04-jwt-revocation.svg) · [下载 Excalidraw 源文件](/images/auth-session-jwt-bff/04-jwt-revocation.excalidraw)

在本地验签之外，再查一份撤销记录，就能主动拒绝尚未过期的 JWT。例如为 token 分配唯一 `jti`，退出或封禁时把它加入撤销表，记录保留到该 token 的有效期结束。

撤销单个 token 和封禁整个用户是不同需求。后者可以借助用户维度的有效凭证索引或版本号，但校验方仍需要获得最新状态，不能只比较 JWT 内部自带的数据。

这个方案保留了 JWT 的声明格式，也增加了在线依赖。既有系统需要兼容 JWT 时可以这样扩展；新系统若每次都要查询完整会话，也应比较直接使用不透明 token 是否更省事。

查到的撤销结果如果再缓存十秒，就可能引入接近十秒的额外撤销延迟。RFC 7662 同样指出，缓存内省结果会在查询成本和状态新鲜度之间形成取舍，缓存也不能越过 token 的过期时间。见 [RFC 7662 的安全说明](https://www.rfc-editor.org/rfc/rfc7662.html#section-4)。

## 方案五：Access Token + Refresh Token

![短期访问令牌调用 API，刷新令牌只发给授权服务器，并轮换和检测复用](/images/auth-session-jwt-bff/05-access-refresh-token.svg)

[查看 SVG 大图](/images/auth-session-jwt-bff/05-access-refresh-token.svg) · [下载 Excalidraw 源文件](/images/auth-session-jwt-bff/05-access-refresh-token.excalidraw)

双 Token 描述的是凭证分工，可以与前面的方案组合：

- Access Token（AT）用于访问资源，通常采用较短有效期，可以是 JWT，也可以是不透明 token。
- Refresh Token（RT）发给授权服务器换取新 AT，不应作为访问业务 API 的凭证。

图中画的是 RT 轮换：使用 `RT-1` 刷新后得到新 AT 和 `RT-2`，旧 RT 失效，授权服务器保留它们的关联。发现旧 RT 被再次使用时，可以判断发生了复用并撤销相关授权。

对于公共客户端，RFC 9700 要求使用发送者约束的 RT，或者 RT 轮换来检测重放；并不是所有系统都必须同时采用两种机制。见 [RFC 9700 §4.14](https://www.rfc-editor.org/rfc/rfc9700.html#section-4.14)。

双 Token 也没有自动实现即时退出：撤销 RT 可以阻止后续续签，已经签发的 AT 是否还有效，取决于资源服务的校验策略。

实现时尤其要处理并发刷新。多个请求同时遇到过期，不应各自拿同一个 RT 去刷新；通常需要合并刷新操作，明确轮换的原子性、网络重试和失败后的重新登录行为。图中没有指定客户端的存储方式，浏览器与原生 App 需要分别设计。

## 方案六：SPA + BFF + 会话 Cookie

![SPA 仅持有会话 Cookie，BFF 保管 OAuth 令牌并代理 API 调用](/images/auth-session-jwt-bff/06-bff-session.svg)

[查看 SVG 大图](/images/auth-session-jwt-bff/06-bff-session.svg) · [下载 Excalidraw 源文件](/images/auth-session-jwt-bff/06-bff-session.excalidraw)

BFF（Backend for Frontend）在 SPA 和资源 API 之间承担 OAuth 客户端职责。浏览器拿会话 Cookie 访问 BFF；BFF 保存 AT、RT，完成刷新，并在代理资源请求时附上 AT。

这样，浏览器脚本无需持有 OAuth 令牌，内部 API 仍可使用 JWT。BFF 增加了服务部署和代理转发成本，也要限制可代理的目标，防止被当成任意请求转发器。

[RFC 10017](https://www.rfc-editor.org/rfc/rfc10017.html#section-6.1) 将 BFF 列为浏览器 OAuth 架构中安全性较高的方案。它同时讨论了令牌中介后端和纯浏览器 OAuth 客户端，不能据此得出“SPA 只有一种合法实现”。只访问同域自有后端时，也可以直接使用会话，不必为分层而引入完整 OAuth。

`HttpOnly` 能阻止脚本直接读 Cookie，无法阻止已经执行的恶意脚本借用户浏览器发请求。因此 BFF 仍要防 XSS，Cookie 接口仍要有适合部署方式的 CSRF 防护。见 [OWASP CSRF Prevention](https://cheatsheetseries.owasp.org/cheatsheets/Cross-Site_Request_Forgery_Prevention_Cheat_Sheet.html)。

如果确实只能部署纯 SPA，使用 OAuth 时应采用授权码流程和 PKCE，并单独评估存储、续期和 XSS 风险；`localStorage + RT` 不是一个可以直接套用的安全默认值。

## 方案七：对外不透明 token，对内短期 JWT

![网关校验外部凭证后向令牌服务兑换受限的内部 JWT，由内部 API 验签](/images/auth-session-jwt-bff/07-gateway-token-exchange.svg)

[查看 SVG 大图](/images/auth-session-jwt-bff/07-gateway-token-exchange.svg) · [下载 Excalidraw 源文件](/images/auth-session-jwt-bff/07-gateway-token-exchange.excalidraw)

还可以把边界控制和内部调用拆开。外部客户端提交不透明 token，网关先确认它有效，再向受信任的令牌服务兑换内部 JWT。内部 JWT 限定目标服务、权限范围和较短有效期，供下游校验。

这是基于令牌兑换能力的一种组合设计。[RFC 8693](https://www.rfc-editor.org/rfc/rfc8693.html) 定义了 OAuth Token Exchange，但没有要求所有网关都采用图中的格式或部署方式。

实现这类架构时，需要阻止外部请求绕过网关，也不能相信客户端自行提交的身份头。内部服务必须验证令牌来自受信任的签发方，且受众和权限与当前操作相符。

外部凭证被撤销后，网关可以停止新的兑换；已经签发的内部 JWT 不会因此自动同步失效。RFC 8693 明确说明，输入、输出 token 之间并不存在通用的撤销联动保证。若业务要求立即阻断，还要增加失效传播或在线状态检查。

## 怎样按需求选择

下面是基于上述机制的工程判断，具体选择仍取决于已有身份系统和部署条件。

| 需求 | 可优先评估的方案 | 需要接受的成本 |
| --- | --- | --- |
| 自有 Web 应用，需要集中退出和设备管理 | Session + Cookie | 会话存储与 Cookie 防护 |
| 多端 API，希望统一管理凭证 | 不透明 token + 状态服务 | 在线查询、过期与撤销管理 |
| 多个服务需要独立校验，可接受短暂状态滞后 | 短期 JWT | 密钥管理与撤销窗口 |
| 已使用 JWT，又需要主动撤销 | JWT + 撤销表或版本校验 | 状态依赖与缓存失效 |
| 需要短期访问凭证和较长登录体验 | 双 Token，与其他架构组合 | 安全存储、刷新轮换与并发处理 |
| SPA 接入 OAuth，且可部署服务端 | BFF + 会话 Cookie | 代理服务、令牌保管与运维 |
| 外部需要集中控制，内部需要受限身份传递 | 网关校验 + 内部令牌兑换 | 信任边界与撤销传播 |

选型前先写清两个时间要求：**封禁后最多多久拒绝请求，权限变化后最多多久使用新权限。** 再检查每条访问路径是否满足要求，包括网关缓存、服务缓存和已签发的令牌。

Session 如果缓存旧角色，权限也会过时；JWT 如果每次查询最新权限，也能得到实时结果。凭证的名字不能替代具体的授权设计。

## 阅读原文时需要补充的几个边界

| 容易形成的理解 | 更准确的边界 |
| --- | --- |
| 看到 Cookie，就能确认网站使用服务端会话存储 | Cookie 也能装客户端会话状态。例如 [Rails CookieStore](https://api.rubyonrails.org/classes/ActionDispatch/Session/CookieStore.html) 将会话数据放进加密 Cookie，不能据此推断某网站的完整实现。 |
| JWT 放 Header 就必须存 `localStorage` | 内存等位置也能保存凭证。Header 是否由脚本主动设置与凭证格式是两件事；OAuth 回调和刷新接口还要分别分析 CSRF。 |
| `HttpOnly` 可以防住 XSS，`SameSite` 可以包办 CSRF | 前者限制 Cookie 的脚本读取，后者约束跨站携带；输入输出处理、脚本安全和 CSRF 校验仍需按接口设计。 |
| RFC 10017 在 2025 年发布 | [RFC Editor](https://www.rfc-editor.org/rfc/rfc10017.html) 标注的发布时间是 **2026 年 8 月**，不要把早期草案时间当成 RFC 发布时间。 |

本文配图均附有 `.excalidraw` 源文件，可下载后在 [Excalidraw](https://excalidraw.com/) 中打开修改。图中的五分钟、十秒等数字用于解释时间窗口，不是生产环境的统一配置建议。
