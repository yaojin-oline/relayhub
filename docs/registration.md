# 邮箱验证码注册 API

前提：实例开启多用户模式，owner 已配置并启用 SMTP（`smtp_enabled`、`smtp_host`、`smtp_from` 等现有设置）。注册邮件独立于业务通知总开关 `notify_enabled`。未满足条件时两个注册接口均返回 403。

所有请求使用 `Content-Type: application/json`；以下接口均无需登录 Cookie。沿用 `{ "ok": true, "data": ... }` / `{ "ok": false, "error": ... }` 响应结构。

## 1. 发送注册验证码

`POST /api/auth/register/code`

```json
{"email":"user@example.com"}
```

成功返回：

```json
{"ok":true,"data":{"id":"<challenge ID>","expires_at":1800000000}}
```

验证码只通过 SMTP 邮件发送，不出现在 API 响应或日志中，数据库只存 SHA-256 哈希。复用现有随机验证码生成器，验证码为 32 位十六进制字符串。有效期 10 分钟；重新发送后旧 challenge 失效，SMTP 发送失败时撤销本次 challenge。

邮箱去除首尾空白并转小写，必须为单一邮箱地址（不接受显示名）。已有注册邮箱或通知绑定邮箱不能重复注册。

## 2. 提交注册

`POST /api/auth/register`

```json
{
  "id":"<challenge ID>",
  "email":"user@example.com",
  "code":"<邮件中的验证码>",
  "username":"new-user",
  "password":"your-password"
}
```

成功返回公开用户对象（不含密码哈希）。用户名规则与手动创建账号一致；密码不能为空，最多 72 字节，使用现有 bcrypt。验证码忽略首尾空白和字母大小写。

注册固定创建启用的 `member`，客户端传入的 `role` / `enabled` 不生效。验证、创建用户、保存注册邮箱、建立已验证的邮箱通知绑定和消费验证码在同一数据库事务中完成。验证码只可使用一次；任一步持久化失败时回滚。注册邮箱独立保存，解绑或修改通知邮箱不会释放注册身份；删除账号时一并清理。

注册成功后调用现有 `POST /api/auth/login`（`username`、`password`）取得登录 Cookie，再使用其他需登录接口。

## 限制与错误

限流使用数据库持久化的分钟窗口，不信任客户端传入的转发 IP 请求头。

- 发码：同 IP 每分钟 3 次，同邮箱每分钟 1 次，实例每分钟 100 次。
- 验证：同 IP 每分钟 5 次，实例每分钟 100 次；每个 challenge 最多 5 次错误尝试，跨 IP 累计。
- 400：请求/注册信息无效，或验证码错误、过期、失效、已使用、尝试次数耗尽。
- 403：注册前提未满足。
- 409：用户名或邮箱冲突。
- 429：触发限流，返回 `Retry-After: 60`。
- 502：邮件发送失败，隐藏 SMTP 远端错误详情。
- 500：存储等内部错误。

SQLite 通过 `0010_registration.sql` 自动升级；PostgreSQL 启动时自动补齐对应表。注册 challenge 与登录后的通知绑定 challenge 隔离。
