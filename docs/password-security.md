# 后端账号安全接口

所有写请求使用 `Content-Type: application/json`；登录态使用 `rh_session` Cookie。
响应沿用 `{ "ok": true, "data": ... }` / `{ "ok": false, "error": "..." }`。

## 修改自己的密码

`PUT /api/auth/password`

```json
{"old_password":"原密码","new_password":"新密码"}
```

必须登录且旧密码正确；新密码不可为空、不可与旧密码相同，最多 72 字节。
成功返回 `{"changed":true,"reauthenticate":true}`，并撤销该用户所有会话，需重新登录。
此接口对 owner 和 member 均开放，不接受目标用户 ID。

## 忘记密码

1. `POST /api/auth/password/reset/code`，请求 `{"email":"user@example.com"}`。
   返回 `{"id":"验证码凭证 ID","expires_at":1234567890}`。
2. `POST /api/auth/password/reset`，请求：

```json
{"id":"验证码凭证 ID","email":"user@example.com","code":"邮件验证码","password":"新密码"}
```

两步均不要求登录。使用实例初始管理员保存的 SMTP 配置，无需开启业务通知或多用户模式。
接收地址必须是注册时验证的邮箱或用户当前已验证的邮件绑定；归属不唯一、未知或停用的用户不发送邮件。
未知邮箱也返回相同结构的无效凭证。注册邮箱在通知解绑后仍可用于重置。
验证码有效期 10 分钟、最多错误 5 次；发送和验证均有 IP、邮箱或全局限流。
重新发送替换旧验证码，改密使之前签发的重置凭证失效；成功重置同时撤销所有会话和重置凭证。
注册、通知绑定、密码重置的验证码互不通用。发送失败会撤销对应重置凭证。

## 初始密码限制

登录和 `/api/auth/me` 返回的用户包含 `must_change_password`。
新实例的初始管理员必须改密后才能访问业务 API，包括单用户模式和 `/v1/`。
登录、查询登录状态、退出和密码重置仍可使用；已登录用户可调用上述自身改密接口。
成功改密清除数据库标记。升级时会识别仍匹配 `initial_password.txt` 的管理员密码并设置限制。

## SMTP 测试

`POST /api/notification/test`，请求 `{"email":"收件邮箱"}`；`{}` 使用配置中的发件邮箱作为收件人。
必须登录，使用当前用户已保存的 SMTP 配置，独立于业务通知总开关。
实际 SMTP DATA 获得成功响应后返回 `{"sent":true}`；失败返回 HTTP 502 和具体连接、TLS 或 SMTP 错因。
`smtp_tls_mode` 只接受 `tls`、`starttls`、`plain`（忽略首尾空白和大小写）；非法值保存时返回 HTTP 400。

## 全局权限与维护

多用户开关、全局规则修改、telemetry 开关/ID/endpoint 修改均要求 owner 会话，包含通用设置保存路径。
规则修改后刷新所有已创建的用户 Manager。后台维护启动时及每日清理过期认证会话，错误写入日志。
