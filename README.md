# 网课查课服务状态

状态页：https://xiaofeixiang007.github.io/course-query-status/

本公开仓库只包含静态状态页面、公开快照和外部只读 GET 探测脚本，不含业务后端、用户数据、生产配置或凭据。

GitHub Pages 从 main 分支的 /docs 目录发布。Actions 工作流的目标间隔为 5 分钟，也可手动运行；检查首页、业务就绪接口和静态资源清单，连续两次失败记录事件，连续两次成功后关闭事件。仓库变量 STATUS_TARGET_URL 可设置目标 HTTPS 来源。

自动探测依赖 GitHub Actions 可用。未运行或调度延迟时，页面只显示最近一次结果；超过 15 分钟显示数据延迟，不代表当前状态。状态页不包含独立告警通道，业务未就绪可能表示维护或故障。
