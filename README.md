# 网课查课服务状态

状态页：https://xiaofeixiang007.github.io/course-query-status/

本公开仓库仅包含静态状态页面和外部只读 GET 探测脚本，不含业务后端、用户数据、生产配置或凭据。GitHub Actions 约每 5 分钟检查网站首页、业务就绪接口和静态资源清单；连续两次失败记录事件，连续两次成功后关闭事件。

Pages 来源为 GitHub Actions。可手动触发工作流；仓库变量 STATUS_TARGET_URL 可设置目标 HTTPS 来源。工作流仅在公开仓库的 master/main 分支执行。私有主仓库模板更新后，需同步 status-page/ 四个文件、scripts/status-probe.cjs 和 .github/workflows/status-monitor.yml。仅推送私有主仓库不会更新此站点。

状态页依赖 GitHub 托管和调度，不包含独立告警通道。超过 15 分钟没有新结果时会显示数据延迟；业务未就绪可能表示维护或故障，页面不推测原因。
