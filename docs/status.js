(function () {
  'use strict';
  var names = {
    homepage: '网站首页',
    businessApi: '业务就绪接口',
    staticAssets: '静态资源',
  };
  var overall = document.getElementById('overall');
  var overallTitle = document.getElementById('overall-title');
  var overallDescription = document.getElementById('overall-description');
  var updatedAt = document.getElementById('updated-at');
  var componentRoot = document.getElementById('components');
  var timeline = document.getElementById('timeline');
  var historySummary = document.getElementById('history-summary');
  var incidentsRoot = document.getElementById('incidents');
  var STALE_AFTER_MS = 45 * 60 * 1000;
  var timeFormatter = new Intl.DateTimeFormat('zh-CN', {
    dateStyle: 'medium',
    timeStyle: 'short',
    timeZone: 'Asia/Shanghai',
  });

  function timeText(value) {
    var date = new Date(value);
    return Number.isNaN(date.getTime()) ? '--' : timeFormatter.format(date) + '（北京时间）';
  }
  function node(tag, cls, text) {
    var el = document.createElement(tag);
    if (cls) el.className = cls;
    if (text !== undefined) el.textContent = String(text);
    return el;
  }
  function renderComponents(current) {
    componentRoot.textContent = '';
    Object.keys(names).forEach(function (key) {
      var item = current && current.components && current.components[key];
      var card = node('article', 'component ' + (item ? item.ok ? 'is-up' : 'is-down' : ''));
      var head = node('div', 'component-head');
      head.appendChild(node('span', 'component-dot'));
      head.appendChild(node('strong', '', names[key]));
      card.appendChild(head);
      var text = item ? (item.ok ? '正常' : '异常') + (item.statusCode ? ' · HTTP ' + item.statusCode : '')
        + (Number.isFinite(Number(item.latencyMs)) ? ' · ' + Number(item.latencyMs) + ' ms' : '') : '暂无数据';
      card.appendChild(node('p', '', text));
      componentRoot.appendChild(card);
    });
  }
  function renderTimeline(checks) {
    timeline.textContent = '';
    var recent = Array.isArray(checks) ? checks.slice(-72) : [];
    recent.forEach(function (check) {
      var bar = node('span', 'timeline-bar ' + (check && check.ok ? 'is-up' : check ? 'is-down' : ''));
      bar.title = timeText(check && check.at) + ' · ' + (check && check.ok ? '正常' : '异常');
      bar.setAttribute('aria-label', bar.title);
      timeline.appendChild(bar);
    });
    if (!recent.length) historySummary.textContent = '暂无探测记录';
    else {
      var up = recent.filter(function (check) { return check && check.ok; }).length;
      historySummary.textContent = '最近 ' + recent.length + ' 次探测中 ' + up + ' 次正常；此记录约覆盖最近 ' + Math.ceil(recent.length * 5 / 60) + ' 小时。';
    }
  }
  function renderIncidents(incidents) {
    incidentsRoot.textContent = '';
    var recent = Array.isArray(incidents) ? incidents.slice(0, 12) : [];
    if (!recent.length) {
      incidentsRoot.appendChild(node('p', 'empty', '最近没有已确认的服务中断事件。'));
      return;
    }
    recent.forEach(function (incident) {
      var row = node('article', 'incident');
      var body = node('div');
      body.appendChild(node('strong', '', incident.title || '服务异常'));
      body.appendChild(node('p', '', timeText(incident.startedAt) + (incident.resolvedAt ? ' 至 ' + timeText(incident.resolvedAt) : ' 起')));
      row.appendChild(body);
      row.appendChild(node('span', 'incident-status' + (incident.resolvedAt ? ' is-resolved' : ''), incident.resolvedAt ? '已恢复' : '处理中'));
      incidentsRoot.appendChild(row);
    });
  }
  function render(snapshot) {
    var last = snapshot.current;
    var observed = snapshot.updatedAt || last && last.at;
    var stale = !observed || Date.now() - new Date(observed).getTime() > STALE_AFTER_MS;
    var status = snapshot.status || 'unknown';
    var titles = { operational: '服务正常', degraded: '检测到异常', outage: '检测到服务中断', unknown: '等待首次检测' };
    var descriptions = {
      operational: '网站首页、业务就绪接口和静态资源最近均可访问。',
      degraded: '最近一次探测发现异常；连续失败达到阈值后会记录为服务中断。',
      outage: '首页、业务就绪接口或静态资源的探测连续未通过，可能是计划维护或故障；恢复后连续两次成功才会关闭事件。',
      unknown: '尚未收到有效探测结果。',
    };
    overall.className = 'overall is-' + (stale ? 'stale' : status);
    overallTitle.textContent = stale && status !== 'unknown' ? '监测数据延迟' : titles[status] || titles.unknown;
    overallDescription.textContent = stale && observed
      ? '最近一次探测时间为 ' + timeText(observed) + '。以下状态是最后记录结果。'
      : descriptions[status] || descriptions.unknown;
    updatedAt.textContent = '最近探测：' + timeText(observed);
    renderComponents(last);
    renderTimeline(snapshot.checks);
    renderIncidents(snapshot.incidents);
  }
  function load() {
    fetch('status.json?t=' + Date.now(), { cache: 'no-store', credentials: 'omit' })
      .then(function (response) { if (!response.ok) throw new Error('status'); return response.json(); })
      .then(function (snapshot) {
        if (!snapshot || snapshot.version !== 1 || !Array.isArray(snapshot.checks) || !Array.isArray(snapshot.incidents)) throw new Error('status');
        render(snapshot);
      })
      .catch(function () {
        overall.className = 'overall is-unknown';
        overallTitle.textContent = '暂时无法读取状态';
        overallDescription.textContent = '状态数据暂不可用，请稍后刷新。';
      });
  }
  load();
  window.setInterval(load, 60000);
})();
