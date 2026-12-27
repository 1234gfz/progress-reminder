window.__ModuleLoader__.load({
  id: '@local/progress-reminder',
  factory(require) {
    const React = require('react')
    const h = React.createElement
    const { useCallback, useEffect, useState } = React
    const API = '/dsh-progress-reminder'

    const S = {
      page: {
        display: 'flex',
        flexDirection: 'column',
        gap: '16px',
        padding: '4px 0',
        fontSize: '13px',
        color: 'var(--dsw-alias-label-primary)',
        maxWidth: '640px',
      },
      titleRow: {
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'space-between',
        gap: '12px',
        flexWrap: 'wrap',
      },
      title: { margin: 0, fontSize: '16px', fontWeight: 600 },
      hint: { color: 'var(--dsw-alias-label-secondary)', fontSize: '12px', lineHeight: '1.7' },
      card: {
        display: 'flex',
        flexDirection: 'column',
        gap: '14px',
        padding: '16px',
        borderRadius: '10px',
        border: '1px solid var(--dsw-alias-border-l1)',
        background: 'var(--dsw-alias-bg-layer-1)',
      },
      row: {
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'space-between',
        gap: '16px',
      },
      label: { fontWeight: 500 },
      sub: { color: 'var(--dsw-alias-label-secondary)', fontSize: '12px', marginTop: '2px' },
      number: {
        width: '120px',
        boxSizing: 'border-box',
        padding: '7px 10px',
        borderRadius: '8px',
        border: '1px solid var(--dsw-alias-border-l1)',
        background: 'var(--dsw-alias-bg-layer-2)',
        color: 'var(--dsw-alias-label-primary)',
        fontSize: '13px',
        outline: 'none',
      },
      textarea: {
        width: '100%',
        minHeight: '96px',
        boxSizing: 'border-box',
        resize: 'vertical',
        padding: '10px 12px',
        borderRadius: '8px',
        border: '1px solid var(--dsw-alias-border-l1)',
        background: 'var(--dsw-alias-bg-layer-2)',
        color: 'var(--dsw-alias-label-primary)',
        fontSize: '12.5px',
        lineHeight: '1.65',
        outline: 'none',
      },
      actions: { display: 'flex', alignItems: 'center', gap: '10px', flexWrap: 'wrap' },
      button: {
        padding: '7px 16px',
        borderRadius: '8px',
        border: '1px solid var(--dsw-alias-border-l1)',
        background: 'var(--dsw-alias-bg-layer-2)',
        color: 'var(--dsw-alias-label-primary)',
        cursor: 'pointer',
        fontSize: '13px',
      },
      primary: {
        padding: '7px 16px',
        borderRadius: '8px',
        border: '1px solid var(--dsw-alias-button-primary-fill)',
        background: 'var(--dsw-alias-button-primary-fill)',
        color: 'var(--dsw-alias-label-primary-foreground)',
        cursor: 'pointer',
        fontSize: '13px',
        fontWeight: 600,
      },
      error: { fontSize: '12px', color: '#e5484d', whiteSpace: 'pre-wrap' },
      ok: { fontSize: '12px', color: '#2f9e44' },
      switch: { display: 'flex', alignItems: 'center', gap: '8px', cursor: 'pointer' },
    }

    async function request(action, body) {
      const response = await fetch(API + '?action=' + action, {
        method: body === undefined ? 'GET' : 'POST',
        headers:
          body === undefined
            ? { Accept: 'application/json' }
            : { 'Content-Type': 'application/json' },
        cache: 'no-store',
        body: body === undefined ? undefined : JSON.stringify(body),
      })
      const result = await response.json().catch(() => ({}))
      if (!response.ok || !result.ok) {
        throw new Error(result.error || '请求失败（HTTP ' + response.status + '）')
      }
      return result
    }

    function ProgressReminderPage() {
      const [enabled, setEnabled] = useState(true)
      const [every, setEvery] = useState('6')
      const [text, setText] = useState('')
      const [loaded, setLoaded] = useState(null)
      const [loading, setLoading] = useState(true)
      const [saving, setSaving] = useState(false)
      const [error, setError] = useState('')
      const [notice, setNotice] = useState('')

      const applyConfig = useCallback((config) => {
        setEnabled(config.enabled !== false)
        setEvery(String(config.every))
        setText(config.text || '')
        setLoaded(config)
      }, [])

      const load = useCallback(async () => {
        setLoading(true)
        setError('')
        setNotice('')
        try {
          const result = await request('config')
          applyConfig(result.config)
        } catch (e) {
          setError(e instanceof Error ? e.message : String(e))
        } finally {
          setLoading(false)
        }
      }, [applyConfig])

      useEffect(() => {
        load()
      }, [load])

      const dirty =
        loaded === null ||
        loaded.enabled !== enabled ||
        String(loaded.every) !== String(every).trim() ||
        loaded.text !== text

      const save = useCallback(async () => {
        setSaving(true)
        setError('')
        setNotice('')
        try {
          const n = Number(every)
          if (!Number.isInteger(n) || n < 2) throw new Error('N 必须是大于等于 2 的整数')
          const result = await request('save', { enabled, every: n, text })
          applyConfig(result.config)
          setNotice('已保存，立即生效（无需重启插件）。')
        } catch (e) {
          setError(e instanceof Error ? e.message : String(e))
        } finally {
          setSaving(false)
        }
      }, [applyConfig, enabled, every, text])

      return h(
        'div',
        { style: S.page },
        h(
          'div',
          { style: S.titleRow },
          h('h2', { style: S.title }, '进度提醒'),
          h('span', { style: S.hint }, loading ? '正在读取…' : dirty ? '有未保存修改' : '已同步'),
        ),
        h(
          'div',
          { style: S.hint },
          '每过 N 个模型步，自动提醒 AI 停下来向你汇报当前进度；AI 只要产生了文字回复，计数就会归零重算。改动保存后立即生效。',
        ),
        h(
          'div',
          { style: S.card },
          h(
            'div',
            { style: S.row },
            h(
              'div',
              null,
              h('div', { style: S.label }, '启用进度提醒'),
              h('div', { style: S.sub }, '关闭后不再注入任何提醒消息'),
            ),
            h(
              'label',
              { style: S.switch },
              h('input', {
                type: 'checkbox',
                checked: enabled,
                disabled: loading || saving,
                onChange: (event) => setEnabled(event.target.checked),
              }),
              h('span', null, enabled ? '已开启' : '已关闭'),
            ),
          ),
          h(
            'div',
            { style: S.row },
            h(
              'div',
              null,
              h('div', { style: S.label }, '提醒间隔 N'),
              h('div', { style: S.sub }, '每执行 N 个模型步提醒一次；最小为 2'),
            ),
            h('input', {
              style: S.number,
              type: 'number',
              min: 2,
              step: 1,
              value: every,
              disabled: loading || saving,
              onChange: (event) => setEvery(event.target.value),
            }),
          ),
          h(
            'div',
            null,
            h('div', { style: S.label }, '提醒文本'),
            h(
              'div',
              { style: S.sub },
              '支持 {count} 占位符，会被替换成当前已连续执行的步数。',
            ),
            h('textarea', {
              style: S.textarea,
              value: text,
              spellCheck: false,
              disabled: loading || saving,
              onChange: (event) => setText(event.target.value),
            }),
          ),
        ),
        error ? h('div', { style: S.error }, error) : null,
        notice ? h('div', { style: S.ok }, notice) : null,
        h(
          'div',
          { style: S.actions },
          h(
            'button',
            { style: S.primary, disabled: loading || saving || !dirty, onClick: save },
            saving ? '保存中…' : '保存',
          ),
          h('button', { style: S.button, disabled: loading || saving, onClick: load }, '重新读取'),
        ),
      )
    }

    // 声明依赖的 Client 服务：缺少 slots 时插件保持 inactive，而不是在 apply 里
    // 取到 undefined 后静默 return（那样设置页会永远不出现，且没有任何报错）。
    const inject = ['slots']

    function apply(ctx) {
      const slots = ctx.get('slots')
      if (!slots) return
      slots.inject('settings.section', () =>
        slots.register(
          { name: 'settings.section', id: 'progress-reminder', order: 6, label: '进度提醒' },
          ProgressReminderPage,
        ),
      )
    }

    return { apply, inject }
  },
})
