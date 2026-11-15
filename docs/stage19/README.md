# CampusTrain 本地开发与基础设施部署

## 当前架构

`docker-compose.yml` 只管理 Linux 虚拟机上的 MySQL、Redis、Nacos、RabbitMQ 和 XXL-JOB Admin。8 个 Java 服务在 Windows 本地各运行一个实例：Gateway 8080、user-service 8081、training-service 8082、enrollment-service 8083、auth-service 8084、learning-service 8087、growth-service 8088、community-service 8090。

Windows 服务通过虚拟机 IP 访问中间件；Feign 和 Gateway 仍通过 Nacos 服务发现调用。Prometheus、Grafana、Nginx 和 Java 服务容器不属于当前 Compose。Sentinel Dashboard 可独立运行，Dashboard 不可用不会阻止业务服务启动；规则继续由 Nacos Sentinel datasource 加载。

## 虚拟机基础设施

在虚拟机项目目录准备被 Git 忽略的 `.env`，其中的密码必须与现有数据卷一致。为允许 Windows 访问，`MYSQL_BIND_IP` 和 `REDIS_BIND_IP` 应设置为虚拟机内网地址或 `0.0.0.0`，并通过防火墙限制只允许可信内网访问，不能暴露到公网。

```bash
docker compose config --quiet
docker compose up -d mysql redis nacos rabbitmq xxl-job-admin
docker compose ps
```

MySQL 数据目录、Redis 数据目录和 RabbitMQ 外部卷继续复用现有持久化数据。`deploy/mysql/init/` 只会在空 MySQL 数据目录首次初始化时运行。禁止使用 `docker compose down -v`、`docker volume prune` 或删除业务数据目录。

## Windows 本地启动

先设置本地进程需要的环境变量。当前各模块通过 `spring.config.import` 读取项目根目录被 Git 忽略的 `.env`；从模块目录启动时会读取父目录文件。也可以使用 PowerShell 或 IDEA Run Configuration 注入同名环境变量，操作系统环境变量优先级更高。不要把真实密码、JWT Secret 或 OSS AccessKey 写入源码。

关键连接变量：

- `MYSQL_HOST`、`MYSQL_PORT`、`MYSQL_USERNAME`、`MYSQL_PASSWORD`
- `REDIS_HOST`、`REDIS_PORT`、`REDIS_PASSWORD`
- `NACOS_HOST`、`NACOS_PORT`、`NACOS_CONFIG_NAMESPACE`
- `RABBITMQ_HOST`、`RABBITMQ_PORT`、`RABBITMQ_USERNAME`、`RABBITMQ_PASSWORD`
- `JWT_SECRET`
- `SENTINEL_DASHBOARD`
- `XXL_JOB_ADMIN_ADDRESSES`、`XXL_JOB_ACCESS_TOKEN`、`XXL_JOB_EXECUTOR_IP`
- `OSS_ACCESS_KEY_ID`、`OSS_ACCESS_KEY_SECRET`

构建并按依赖顺序启动：

```powershell
mvn clean package -DskipTests
java -jar user-service/target/user-service-*.jar
java -jar training-service/target/training-service-*.jar
java -jar enrollment-service/target/enrollment-service-*.jar
java -jar auth-service/target/auth-service-*.jar
java -jar learning-service/target/learning-service-*.jar
java -jar growth-service/target/growth-service-*.jar
java -jar community-service/target/community-service-*.jar
java -jar campus-gateway/target/campus-gateway-*.jar
```

通配符仅表示选择当前模块生成的可执行 JAR；PowerShell 自动化启动时应解析出唯一 JAR 后再传给 `java -jar`。启动完成后在 Nacos 中确认每个服务只有一个健康实例，并通过 `http://localhost:8080` 统一访问业务接口。

## 健康检查与故障排查

逐个检查各服务的 `/actuator/health`，并确认 MySQL、Redis、Nacos、RabbitMQ 和 XXL-JOB Admin 可从 Windows 访问。Nacos Config 使用 namespace `campustrain-dev`（实际 namespace ID 以当前环境为准）、group `CAMPUS_TRAIN`；Discovery 使用项目现有 group。不要覆盖与本次清理无关的 DataId。

如果服务无法启动，优先检查环境变量是否传入、虚拟机端口监听/防火墙、Nacos 配置加载日志和同端口残留进程。Sentinel Dashboard 连接失败只影响控制台观察，不应导致业务服务启动失败。正常 traceId、业务日志、Sentinel 429/503、Feign fallback、RabbitMQ 可靠投递和 XXL-JOB 任务能力全部保留。

## 2026-11-15 本地开发架构验收

- 虚拟机只保留 MySQL、Redis、Nacos、RabbitMQ、XXL-JOB Admin 5 个 healthy 容器；原 8 个 Java 服务、Prometheus、Grafana、Nginx 和旧独立 Prometheus 容器已定向删除。
- 删除了已停用的监控卷、无引用匿名卷、旧 Java/监控镜像、无用网络和构建缓存；保留 MySQL、Redis、RabbitMQ、Nacos、XXL-JOB 使用中的 5 个数据卷。根分区使用率由 88% 降至 76%。
- Windows 本地 8 个 Java 服务均以单实例启动，`/actuator/health` 全部为 `UP`；Nacos 每个服务恰好注册 1 个健康实例，旧容器实例为 0。
- `campustrain-common-dev.yaml` 和 `training-service-dev.yaml` 已同步到 Nacos 并读回确认与 Git 一致；公共配置只暴露 health，training 配置不再包含 OSS 人为故障开关。Sentinel Flow/Degrade 独立 DataId 未修改。
- 登录、JWT/Gateway 身份透传、培训详情/目录、重新报名/我的报名/取消、私有 OSS 播放、学习进度与刷盘、成长榜、社区点赞/取消点赞均完成真实调用。报名列表返回 `trainingTitle`，取消后 `training.enrolled_count` 与有效报名数一致。
- 报名 Outbox 为 SENT，通知消费者已写 `notification_record`；RabbitMQ 业务队列消费者在线且无积压。XXL-JOB 执行器从 Windows 注册，Admin 真实触发排行榜重建后 trigger/handle 均为 200。
- Sentinel 实测：`auth-login` 20 并发得到 8 个 HTTP 200 和 12 个 HTTP 429，随后恢复；training-detail 异常注入得到 5 个 500 和 5 个 503，关闭注入并等待熔断窗口后恢复 200；停止 training-service 时 Enrollment Feign fallback 返回 HTTP 503 且未写报名。
