# P1d：通知链路用户隔离

SQLite 迁移 `0007_notification_users.sql` 为六张通知相关表统一设置 `user_id INTEGER NOT NULL DEFAULT 1`。投递归属从关联事件回填，QQ 被动回复凭据从现有 QQ 绑定回填；无绑定的旧凭据归初始 owner。迁移保留事件/投递 ID、验证码哈希、绑定时间、重试状态及回复序号，并将限流和 QQ 回复凭据的主键改为包含 `user_id` 的组合键。两份 schema 导出同步相应约束。

`ReserveNotification(ctx, userID, n, cfg, now)` 以显式传入的 `userID` 为准，按用户检查幂等、去重窗口、每日配额和已验证绑定，并记录事件与投递归属。关联站点必须属于该用户。绑定 API、验证码验证和事件发布使用当前用户。

`DueNotifications(ctx, now)` **保留全局扫描**，因为后台派发器必须处理所有用户的到期投递；若按 owner 过滤，其他用户已入库的通知会被遗漏。扫描沿用全局 `(status,next_attempt)` 索引，每条结果携带 `NotifyDelivery.UserID`，且关联事件的 `Notification.UserID` 与其一致。派发时根据结果中的用户加载通知配置与渠道密钥，某用户关闭通知不阻断其他用户的投递。这里的全局扫描仅负责已持久化的投递，不扩展画像生成的调度范围。

`DeliveryStillBound`、`FinishNotification` 仍通过全局唯一的投递 ID 定位，同时用显式 `userID` 校验投递、事件与绑定归属。其他用户的 ID 不会命中检查或更新。解绑仅跳过本人的待发投递。

`RememberQQReply`、`ReserveQQReply` 按用户隔离凭据与回复额度。预留回复先校验持久化投递及绑定，重试重新读取已预留的回复 ID/序号，防止旧内存副本重复消耗额度。QQ Gateway 尚未识别应用用户时，以 `userID=0` 调用验证码验证，由唯一验证码解析实际用户；重复验证码必须匹配原用户当前的绑定和接收地址。限流按用户与 actor 隔离，系统级每分钟 100 次验证的总保护继续保留在 `user_id=0`。

回归覆盖双用户绑定、验证码与限流、通知幂等/去重/配额、全局扫描、越权 ID、解绑、重试、QQ 凭据和序号隔离，以及旧库迁移、外键和重开数据库。
