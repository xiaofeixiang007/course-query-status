# 网课查课服务状态

状态页：https://xiaofeixiang007.github.io/course-query-status/

本公开仓库仅包含静态状态页面及其 Pages 副本、外部只读 GET 探测脚本和工作流，不含业务后端、用户数据、生产配置或凭据。GitHub Pages 从 main 分支的 /docs 目录发布。

Actions 工作流目标为每 5 分钟检查网站首页、业务就绪接口和静态资源清单，并更新公开快照。连续两次失败记录事件，连续两次成功后关闭事件。可手动触发工作流；仓库变量 STATUS_TARGET_URL 可设置目标 HTTPS 来源。自动探测依赖 GitHub Actions 可用；调度未运行或延迟时，页面只显示最近一次结果，超过 15 分钟会显示数据延迟。

状态页没有独立告警通道；业务未就绪可能表示维护或故障，页面不推测原因。私有主仓库更新后，需同步 status-page/ 四个静态文件、scripts/status-probe.cjs 和 .github/workflows/status-monitor.yml；仅推送私有仓库不会更新此站点。
