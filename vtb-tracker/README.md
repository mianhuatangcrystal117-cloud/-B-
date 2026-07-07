# VTB动态追踪小程序

一个基于微信小程序的B站虚拟主播动态追踪工具，支持动态、视频、直播的实时同步和提醒。

## 功能特性

- 🎭 **虚拟主播管理**：从B站关注列表同步或手动搜索添加虚拟主播
- 📰 **动态追踪**：实时获取虚拟主播的B站动态更新
- 🎬 **视频提醒**：新视频发布时推送通知
- 📡 **直播监控**：开播/下播实时提醒
- 🔔 **订阅消息**：通过微信订阅消息推送更新提醒
- ⏰ **静默时段**：设置免打扰时间段

## 技术架构

| 层级 | 技术 |
|------|------|
| 前端 | 微信小程序原生框架 |
| 后端 | 微信云开发（CloudBase） |
| 数据库 | 云开发数据库（MongoDB） |
| 推送 | 微信订阅消息 |

## 项目结构

```
vtb-tracker/
├── miniprogram/                    # 小程序前端
│   ├── pages/
│   │   ├── index/                  # 首页 - 动态信息流
│   │   ├── vtb-list/               # 虚拟主播列表
│   │   ├── vtb-detail/             # VTB详情页
│   │   ├── live-monitor/           # 直播状态监控
│   │   ├── settings/               # 设置页
│   │   ├── auth/                   # B站授权登录
│   │   └── search/                 # 搜索添加VTB
│   ├── components/
│   │   └── dynamic-card/           # 动态卡片组件
│   └── utils/
│       ├── bilibili-api.js         # B站API封装
│       ├── wbi-sign.js             # WBI签名工具
│       ├── md5.js                  # MD5加密
│       └── storage.js              # 本地缓存管理
├── cloud/                          # 云开发后端
│   └── functions/
│       ├── bilibili-auth/          # B站账号授权
│       ├── sync-follows/           # 同步关注列表
│       ├── poll-dynamics/          # 定时轮询动态
│       ├── poll-live-status/       # 定时轮询直播状态
│       ├── send-notification/      # 发送订阅消息
│       └── user-manage/            # 用户管理
└── project.config.json
```

## 快速开始

### 1. 准备工作

1. 注册微信小程序账号并获取AppID
2. 开通微信云开发
3. 在B站开放平台注册应用（可选）

### 2. 配置项目

1. 修改 `project.config.json` 中的 `appid` 为你的小程序AppID
2. 修改 `miniprogram/app.json` 中的云开发环境ID
3. 在云开发控制台创建以下数据库集合：
   - `users` - 用户表
   - `vtbs` - 虚拟主播表
   - `user_vtbs` - 关注关系表
   - `updates` - 更新记录表
   - `notifications` - 推送记录表

### 3. 部署云函数

在微信开发者工具中，右键点击每个云函数目录，选择"上传并部署"。

### 4. 配置定时触发器

为以下云函数配置定时触发器：
- `poll-dynamics`: 每5分钟
- `poll-live-status`: 每2分钟

### 5. 申请订阅消息模板

在小程序后台申请以下消息模板：
- 动态更新提醒
- 视频更新提醒
- 直播开始提醒

## 使用说明

### 登录B站账号

1. 进入"设置"页面
2. 点击"B站账号"
3. 按照指引获取SESSDATA并输入

### 添加虚拟主播

**方式一：从B站同步**
1. 进入"关注"页面
2. 点击"同步B站关注"
3. 系统自动导入关注列表

**方式二：手动搜索**
1. 点击右上角"+"按钮
2. 搜索虚拟主播名称
3. 点击"添加"

### 开启消息提醒

1. 进入"设置"页面
2. 点击"订阅消息授权"
3. 选择需要开启的提醒类型

## B站API说明

本项目使用以下B站API接口：

| 功能 | API |
|------|-----|
| 用户信息 | `GET /x/web-interface/nav` |
| 关注列表 | `GET /x/relation/followings` |
| 用户动态 | `GET /x/polymer/web-dynamic/v1/feed/space` |
| 视频列表 | `GET /x/space/wbi/arc/search` |
| 直播状态 | `GET /room/v1/Room/get_info` |

**注意**：部分API需要WBI签名，本项目已实现签名算法。

## 频率限制

B站API有频率限制，本项目采用以下策略应对：
- 分批处理：每次定时任务只处理部分VTB
- 请求间隔：每个API请求间保持600ms间隔
- 增量更新：只检查新内容，避免重复请求

## 数据库设计

### users 用户表
```json
{
  "openId": "微信openid",
  "biliUid": "B站UID",
  "biliName": "B站昵称",
  "biliFace": "头像URL",
  "sessdata": "加密存储的SESSDATA",
  "settings": {
    "dynamicNotify": true,
    "videoNotify": true,
    "liveNotify": true,
    "quietStart": "23:00",
    "quietEnd": "08:00"
  }
}
```

### vtbs 虚拟主播表
```json
{
  "biliUid": "B站UID",
  "name": "主播名称",
  "face": "头像URL",
  "roomId": "直播间ID",
  "isLive": false,
  "lastDynamicId": "最新动态ID",
  "lastVideoBvid": "最新视频BV号"
}
```

## 注意事项

1. **SESSDATA有效期**：B站Cookie有效期约30天，需定期重新登录
2. **订阅消息限制**：用户对每个模板只能同意一次
3. **审核要求**：涉及第三方数据需说明数据来源
4. **隐私合规**：用户凭证仅存储在本地和云数据库，不上传第三方

## 开发计划

- [x] Phase 1: 项目初始化
- [ ] Phase 2: B站API集成
- [ ] Phase 3: 前端页面开发
- [ ] Phase 4: 云函数开发
- [ ] Phase 5: 联调与测试
- [ ] Phase 6: 上线准备

## 许可证

MIT License
