# progress-reminder

DeepSeek Harness 插件：每隔 N 步提醒模型停下来，用一两句话向用户汇报当前进度。

## 行为

- 监听 `agent/pre-step`，统计连续步骤数；每 `every` 步向本轮追加一条 `progress-reminder` 通知。
- 用户发新消息，或助手输出可见文字后，计数重置。
- 通知文案支持 `{count}` 占位符，会被替换为当前步数。
- 在设置页「进度提醒」中可开关、修改间隔与文案，保存后下一轮生效。

## 安装

要求：DSH 桌面端或 Web 端，Host 侧提供 `webServer` 服务。

```sh
git clone https://github.com/1234gfz/progress-reminder.git
cd progress-reminder
pnpm install        # 安装 @deepseek-ai/schemastery
dsh plugin --profile <你的profile> add .
```

也可以在 DSH 插件管理界面添加本地目录。安装或重载后，在设置页找到「进度提醒」。

## 配置

| 字段 | 默认值 | 说明 |
| --- | --- | --- |
| `enabled` | `true` | 是否启用 |
| `every` | `6` | 每多少步提醒一次，整数 2–10000 |
| `text` | 见下 | 提醒文案，支持 `{count}` |

默认文案：

> 【进度提醒】你已经连续执行了 {count} 步操作。请先停下来，用一两句话向用户汇报：现在做到哪一步、已经确认了什么、接下来准备做什么，然后再继续。

配置也可通过 `/dsh-progress-reminder` 读写：`GET ?action=config` 获取，`POST ?action=save` 保存 `{ enabled, every, text }`。

## 注意

- 该插件依赖 DSH 的 `agent/pre-step` 生命周期事件，DSH 升级后如失效请先检查事件或服务是否改名。
- 计数基于 step，不等于工具调用次数。

## 许可

暂未指定许可证。
