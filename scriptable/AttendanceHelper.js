/*
 * Copyright (c) iGroup.
 * All rights reserved.
 */

// Explicit shared state for the widget renderer; declared before every helper that reads it.
const WIDGET_RENDER_STATE = { transparent: false, at: null }
const ATTENDANCE_VERSION = "10.10.5"
const ATTENDANCE_BUILD = "weekly-work-hours"

/**
 * 考勤助手
 *
 * @author Kai
 * @date 2026/11/25 11:47
 * @description 展示今日打卡和月历核查，并执行考勤提醒
 */
// ==================================================
// AttendanceHelper
// Scriptable 今日打卡小组件 + 快捷指令提醒
//
// Token 过期或失效时，用账号密码重新登录并写入钥匙串。
// 另一台设备重新登录不会让这把 Token 失效。
// ==================================================
//
// 支持模式：
// manage     管理中心（Scriptable 手动运行默认入口）
// widget     桌面小组件 / 手动预览。组件刷新会拉新数据，失败时用今天的快照
// refresh    快捷指令点击刷新：拉最新数据、回写快照，不弹预览
// leave      离开公司时检查工时是否满 9 小时
// schedule9  工作日根据上班时间预约“快满 9 小时”提醒
// near9      工作日下午定时检查是否快满 / 已满 9 小时
// week       打开多日考勤历史，沿用已有小组件链接
// debug      查看接口解析结果
// update     从 GitHub 下载最新脚本并覆盖当前文件
//
// 快捷指令参数采用三行文本，一条指令同时带上动作和账号：
// refresh
// 账号
// 密码
// 设备 ID 在本机首次保存账号时自动生成并持久化。
// 第一行换成 leave、schedule9、near9、debug、update 就是对应动作。
// 脚本会把账号写入钥匙串，桌面自动刷新不用再传。点小组件走「更新打卡小组件」。
//
// Scriptable 脚本建议命名：
// AttendanceHelper
//
// ==================================================


// ==================== 配置区 ====================

const CONFIG = {
  // 正式打卡接口
  API_BASE: "https://api.hikiot.com/api-attendance/v1/statistics/v2/individual/single/daily",

  // 初始 Bearer Token，不要带 Bearer 前缀。钥匙串里已有新 Token 时优先用钥匙串
  TOKEN: "",

  // 登录账号。留空，由快捷指令写入钥匙串，避免更新脚本时被覆盖
  USERNAME: "",

  // 登录密码明文。留空，由快捷指令写入钥匙串。提交前按网页登录页同一套 AES 加密
  PASSWORD: "",

  // 密码登录接口。成功时 data.token 是新的 Bearer Token
  LOGIN_URL: "https://api.hikiot.com/api-saas/open/v1/pwdLogin",

  // 网页端固定的客户端标识，不是用户 Token
  LOGIN_BASIC: "Basic bGluay13ZWI6bGluaw==",

  // 钥匙串键名。登录成功后把新 Token 存在这里，小组件下次直接用
  TOKEN_KEYCHAIN: "attendance-helper-token",

  // 账号在钥匙串里的键名。更新脚本不会清掉
  USERNAME_KEYCHAIN: "attendance-helper-username",

  // 密码在钥匙串里的键名
  PASSWORD_KEYCHAIN: "attendance-helper-password",

  // 设备编号 在钥匙串里的键名
  DEVICE_KEYCHAIN: "attendance-helper-device-id",

  // 已登记的 deviceid。留空，由快捷指令写入钥匙串。未登记时走短信安全验证
  DEVICE_ID: "",

  // 密码登录返回这个业务码时，表示当前 deviceid 还没登记
  NEW_DEVICE_CODE: 104004,

  // 新设备发短信。请求体是手机号和滑块参数
  SEND_MESSAGE_URL: "https://api.hikiot.com/api-saas/open/v3/sendMessage",

  // 短信验证码登录。通过后 data.token 是新的 Bearer Token
  CODE_LOGIN_URL: "https://api.hikiot.com/api-saas/open/v1/codeLogin",

  // 公司名称，用于通知文案
  COMPANY_NAME: "iGroup",

  // 点击小组件后运行的快捷指令名称。
  // 快捷指令只放 Scriptable「刷新所有小组件」，并关闭「显示运行时」
  SHORTCUT_NAME: "更新打卡小组件",
  CHECK_SHORTCUT_NAME: "检查打卡",

  // 弹性工作制核心时间：迟于 09:30 到岗记迟到；核心时间要求在岗至 16:30
  CORE_START: "09:30",
  CORE_END: "16:30",

  // 满多少小时算达标（包含 1 小时午休）
  TARGET_HOURS: 9,

  // 提前多少分钟提醒快满 9 小时
  NEAR_MINUTES: 5,

  // 工作日早上开始拉上班卡。未到这个时间，下次刷新就定在这里
  MORNING_REFRESH_START: "08:00",

  // 过了这个时间还没有上班卡，当天不再轮询
  MORNING_REFRESH_END: "11:00",

  // 早上还没打到上班卡时的间隔。系统不一定按时执行
  MORNING_REFRESH_MINUTES: 10,

  // 最近一次成功获取的标准化考勤快照。锁屏和桌面组件只读这份快照
  ATTENDANCE_CACHE_KEY: "attendance-summary-snapshot-v1",

  // 中国节假日接口。休息日隐藏小组件内容，调休补班仍显示
  HOLIDAY_API_BASE: "https://timor.tech/api/holiday/info",

  // 节假日结果缓存小时数
  HOLIDAY_CACHE_HOURS: 12,

  // 节假日接口失败时退回周一至周五
  HOLIDAY_FALLBACK_TO_WEEKDAY: true,

  // 接口固定参数
  ID: "myStatic",

  // 公开仓库。更新脚本时直接下载，不需要 GitHub Token
  GITHUB_REPO: "biannian/attendance-helper-ios",

  // 仓库里的脚本路径
  GITHUB_SCRIPT_PATH: "scriptable/AttendanceHelper.js",

  // 更新时读取的分支。手机拉到的就是这个分支上的文件
  GITHUB_REF: "main",

  // 登录后要进入的团队。留空则用账号里的当前团队，没有当前团队时用第一个
  TEAM_NO: "",

  // 账号详情，用来确定团队编号
  ACCOUNT_DETAIL_URL: "https://api.hikiot.com/api-saas/v1/account/detail",

  // 选定团队。未选团队时，打卡接口会返回登录状态已失效
  TEAM_CHANGE_URL: "https://api.hikiot.com/api-link-saas/v3/team/change"
}

// 密钥必须在主入口的 await 之前赋值。
// 登录发生在第一次 await 期间，写在后面会触发暂时性死区，读不到 LOGIN_AES_KEY。

/** 网页登录页 AES-256 密钥，按 UTF-8 字节使用 */
const LOGIN_AES_KEY = "I0YmM5NTgtY2IyYi00OWIzLWFkZTktZj"

/** 网页登录页 AES 初始向量 */
const LOGIN_AES_IV = "BjNzhiZDctOGMxOS"

/** AES S 盒 */
const AES_SBOX = [
  0x63, 0x7c, 0x77, 0x7b, 0xf2, 0x6b, 0x6f, 0xc5, 0x30, 0x01, 0x67, 0x2b, 0xfe, 0xd7, 0xab, 0x76,
  0xca, 0x82, 0xc9, 0x7d, 0xfa, 0x59, 0x47, 0xf0, 0xad, 0xd4, 0xa2, 0xaf, 0x9c, 0xa4, 0x72, 0xc0,
  0xb7, 0xfd, 0x93, 0x26, 0x36, 0x3f, 0xf7, 0xcc, 0x34, 0xa5, 0xe5, 0xf1, 0x71, 0xd8, 0x31, 0x15,
  0x04, 0xc7, 0x23, 0xc3, 0x18, 0x96, 0x05, 0x9a, 0x07, 0x12, 0x80, 0xe2, 0xeb, 0x27, 0xb2, 0x75,
  0x09, 0x83, 0x2c, 0x1a, 0x1b, 0x6e, 0x5a, 0xa0, 0x52, 0x3b, 0xd6, 0xb3, 0x29, 0xe3, 0x2f, 0x84,
  0x53, 0xd1, 0x00, 0xed, 0x20, 0xfc, 0xb1, 0x5b, 0x6a, 0xcb, 0xbe, 0x39, 0x4a, 0x4c, 0x58, 0xcf,
  0xd0, 0xef, 0xaa, 0xfb, 0x43, 0x4d, 0x33, 0x85, 0x45, 0xf9, 0x02, 0x7f, 0x50, 0x3c, 0x9f, 0xa8,
  0x51, 0xa3, 0x40, 0x8f, 0x92, 0x9d, 0x38, 0xf5, 0xbc, 0xb6, 0xda, 0x21, 0x10, 0xff, 0xf3, 0xd2,
  0xcd, 0x0c, 0x13, 0xec, 0x5f, 0x97, 0x44, 0x17, 0xc4, 0xa7, 0x7e, 0x3d, 0x64, 0x5d, 0x19, 0x73,
  0x60, 0x81, 0x4f, 0xdc, 0x22, 0x2a, 0x90, 0x88, 0x46, 0xee, 0xb8, 0x14, 0xde, 0x5e, 0x0b, 0xdb,
  0xe0, 0x32, 0x3a, 0x0a, 0x49, 0x06, 0x24, 0x5c, 0xc2, 0xd3, 0xac, 0x62, 0x91, 0x95, 0xe4, 0x79,
  0xe7, 0xc8, 0x37, 0x6d, 0x8d, 0xd5, 0x4e, 0xa9, 0x6c, 0x56, 0xf4, 0xea, 0x65, 0x7a, 0xae, 0x08,
  0xba, 0x78, 0x25, 0x2e, 0x1c, 0xa6, 0xb4, 0xc6, 0xe8, 0xdd, 0x74, 0x1f, 0x4b, 0xbd, 0x8b, 0x8a,
  0x70, 0x3e, 0xb5, 0x66, 0x48, 0x03, 0xf6, 0x0e, 0x61, 0x35, 0x57, 0xb9, 0x86, 0xc1, 0x1d, 0x9e,
  0xe1, 0xf8, 0x98, 0x11, 0x69, 0xd9, 0x8e, 0x94, 0x9b, 0x1e, 0x87, 0xe9, 0xce, 0x55, 0x28, 0xdf,
  0x8c, 0xa1, 0x89, 0x0d, 0xbf, 0xe6, 0x42, 0x68, 0x41, 0x99, 0x2d, 0x0f, 0xb0, 0x54, 0xbb, 0x16
]

/** AES 轮常数 */
const AES_RCON = [0x00, 0x01, 0x02, 0x04, 0x08, 0x10, 0x20, 0x40, 0x80, 0x1b, 0x36]

let now = new Date()
// 独立的快捷指令入口由安装器/更新器从同一份源码生成，无额外账号配置。
const isCheckWorker = /(?:^|\/)AttendanceCheck\.js$/.test(String(module.filename || ""))
let quietForegroundCheck = false

// 小组件样式配置必须在主入口执行前初始化。
// 主入口会在文件继续向下解析前 await 渲染流程，不能把这些 const 放在渲染器后面。
const WIDGET_STYLE_IDS = ["cyber", "fitness", "minimal", "heatmap"]
const WIDGET_STYLE_DEFAULTS = { small: "minimal", medium: "fitness", large: "heatmap" }

/** 本次启动解析出的模式，以及快捷指令带来的账号 */
const launch = readLaunchRequest()

loadAccountFromKeychain(launch.account && launch.account.deviceId)

/** 快捷指令写入账号失败时的说明。空字符串表示没有失败 */
let accountSaveError = ""

if (launch.account) {
  try {
    saveAccountToKeychain(launch.account)
  } catch (e) {
    accountSaveError = String(e && e.message ? e.message : e)
  }
}

const mode = isCheckWorker && !["refresh","widget","leave","check","recheck","sync_warning","confirm_missed","snooze","schedule9","near9","update","account"].includes(launch.mode) ? "check" : launch.mode


// ==================== 主入口 ====================

if (config.runsInWidget) {
  // 时间线刷新和「刷新所有小组件」都走这里，需要拉到最新打卡。
  // 锁屏或网络失败时改用今天的快照，倒计时仍按当前时刻重算。
    // 翻月只改变本地选月，优先用缓存立即重绘。
    const monthChanged = saveWidgetCalendarAction(args.widgetAction?.id)
    const widgetWorkday = await isChinaWorkday(now)
    let data = !widgetWorkday ? { ok: true, isRestDay: true }
        : monthChanged ? loadCachedAttendanceSummary() : await getAttendanceSummary()
    // A first-time calendar interaction may have no cache; recover via the normal fetch.
    if (widgetWorkday && monthChanged && !data.ok) data = await getAttendanceSummary()
    // Only a fresh server response can schedule a new advance reminder.
    if (readWidgetLayout(args.widgetParameter) === "controls" &&
        ["small", "medium"].includes(config.widgetFamily) &&
        args.widgetAction?.id === "attendance-reminder" &&
        typeof args.widgetAction.isOn === "boolean" && CONFIG.USERNAME) {
        await updateWidgetAdvanceReminder(args.widgetAction.isOn, data)
    }
  if (!data.ok) {
    const cached = loadCachedAttendanceSummary()
    if (cached.ok) {
      data = cached
    }
  }
  const widget = await createWidget(data, undefined, undefined, undefined, widgetWorkday)
  Script.setWidget(widget)
  Script.complete()
} else if (accountSaveError) {
  if (isLaunchedFromShortcut() || isCheckWorker) { Script.setShortcutOutput({ok:false,message:accountSaveError}); await notify("考勤账号配置失败",accountSaveError) }
  else await presentMessage("设置账号", accountSaveError)
  Script.complete()
} else if (mode === "account") {
  if (isLaunchedFromShortcut() || isCheckWorker) Script.setShortcutOutput({ok:true,message:"账号已保存"})
  else await presentMessage("设置账号", "已记在钥匙串。之后更新脚本不会覆盖账号、密码和设备编号。")
  Script.complete()
} else {
  const fromShortcut = isLaunchedFromShortcut() || isCheckWorker
  let checkResult = null
  if (mode === "widget" || mode === "refresh") {
    checkResult = await runWidgetUpdate({ presentPreview: !fromShortcut && mode !== "refresh" })
  } else if (mode === "leave" || mode === "check" || mode === "recheck") {
    checkResult = await handleLeaveCompany(undefined, mode === "leave")
  } else if (mode === "sync_warning") {
    checkResult = readCheckoutWarningResolution()
  } else if (mode === "confirm_missed" || mode === "snooze") {
    checkResult = await handleCheckoutDecision(mode)
  } else if (mode === "schedule9") {
    checkResult = await handleScheduleNineHours()
  } else if (mode === "near9") {
    checkResult = await handleNearNineHours()
  } else if (mode === "debug") {
    await handleDebug()
  } else if (mode === "week") {
    // 点击中号组件后直接打开全屏考勤历史。
    try {
      await showMainMenu()
    } catch (e) {
      await presentMessage("考勤历史", "页面无法打开，请重试。\n" + managementErrorText(e))
    }
  } else if (mode === "update") {
    await handleUpdateScript()
  } else {
    await showMainMenu()
  }

  if (fromShortcut && checkResult) {
    const output=checkoutShortcutOutput(checkResult,mode)
    if(CONFIG.USERNAME) { try { const key=phoneWarningRequestKey(); if(output.focusAction==="on") Keychain.set(key,"1"); else if(output.focusAction==="off" && Keychain.contains(key)) Keychain.remove(key) } catch (_) {} }
    Script.setShortcutOutput(output)
  }
  Script.complete()
}


/**
 * 是否由快捷指令或 Siri 拉起
 *
 * 点击桌面小组件会打开快捷指令。这时再弹预览会离开桌面，桌面快照往往不更新。
 *
 * @return 是快捷指令拉起时返回 true
 * @author Kai
 * @date 2026/11/19 20:50
 */
function isLaunchedFromShortcut() {
  if (config.runsWithSiri) {
    return true
  }

  const shortcutParam = args.shortcutParameter
  if (shortcutParam !== undefined && shortcutParam !== null && String(shortcutParam).length > 0) {
    return true
  }

  return false
}

/**
 * 解析小组件参数或快捷指令参数
 *
 * 快捷指令可以传词典，或传四行文本。带账号时记入钥匙串。
 *
 * @return 模式和账号。没有账号时 account 为 null
 * @author Kai
 * @date 2026/11/23 18:25
 */
function readLaunchRequest() {
    // 识别旧版中号组件链接携带的历史查询动作。
    if (!config.runsInWidget && !isLaunchedFromShortcut() && !isCheckWorker && args.queryParameters && ["week", "manage"].includes(args.queryParameters.mode)) {
        return { mode: args.queryParameters.mode, account: null }
    }

    // 布局参数只在桌面组件中使用，仍以普通小组件模式加载考勤。
    if (config.runsInWidget && readWidgetLayout(args.widgetParameter)) {
        return { mode: "widget", account: null }
    }

  const raw = config.runsInWidget
      ? (args.widgetParameter || "widget")
      : (args.shortcutParameter || args.widgetParameter || (isCheckWorker ? "check" : config.runsWithSiri ? "refresh" : "manage"))

  return parseLaunchParameter(raw)
}

/**
 * 把快捷指令参数拆成运行模式和账号
 *
 * 四行文本时，第一行是动作，后面三行是账号、密码、设备编号。
 * 这样一条快捷指令就能完成登录和对应动作。
 *
 * @param raw 小组件参数、快捷指令文本或词典
 * @return 模式和账号
 * @author Kai
 * @date 2026/11/23 18:34
 */
function parseLaunchParameter(raw) {
  let data = raw

  if (typeof raw === "string") {
    const text = raw.trim()

    if (text.startsWith("{")) {
      try {
        data = JSON.parse(text)
      } catch (e) {
        return { mode: text.toLowerCase(), account: null }
      }
    } else {
      const lines = text.split(/\r?\n/)
      const modeName = String(lines[0] || "").trim().toLowerCase()

      if (lines.length >= 3 && isLaunchMode(modeName)) {
        return {
          mode: modeName,
          account: {
            username: lines[1].trim(),
            password: lines[2],
            deviceId: lines.slice(3).join("\n").trim()
          }
        }
      }

      return { mode: modeName || "widget", account: null }
    }
  }

  if (!data || typeof data !== "object" || Array.isArray(data)) {
    return {
      mode: String(data || "widget").trim().toLowerCase() || "widget",
      account: null
    }
  }

  const username = String(data.username || data.userName || data.user || "").trim()
  const password = data.password == null ? "" : String(data.password)
  const deviceId = String(data.deviceId || data.deviceid || data.deviceID || "").trim()
  const modeText = String(data.mode || data.action || "").trim().toLowerCase()
  const hasAccount = !!(username || password || deviceId)
  const account = hasAccount
      ? { username: username, password: password, deviceId: deviceId }
      : null

  return {
    mode: modeText || (hasAccount ? "account" : "widget"),
    account: account
  }
}

/**
 * 判断快捷指令第一行是不是已知动作
 *
 * @param mode 参数第一行
 * @return 是 refresh、leave 这类动作时返回 true
 * @author Kai
 * @date 2026/11/23 18:34
 */
function isLaunchMode(mode) {
  return [
    "widget",
    "manage",
    "refresh",
    "leave",
    "check",
    "recheck",
    "sync_warning",
    "confirm_missed",
    "snooze",
    "schedule9",
    "near9",
    "week",
    "debug",
    "update",
    "account"
  ].indexOf(mode) !== -1
}

/**
 * 从钥匙串恢复账号、密码和设备编号
 *
 * 脚本文件会被更新覆盖，这三项只认钥匙串。
 *
 * @author Kai
 * @date 2026/11/23 18:25
 */
function generateDeviceId() {
  // deviceid 只用于标识当前 Scriptable 安装实例，不作为认证凭据。
  // 使用 UUID v4 格式，并在首次保存账号时写入 Keychain。
  return "xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx".replace(/[xy]/g, character => {
    const random = Math.floor(Math.random() * 16)
    const value = character === "x" ? random : (random & 0x3) | 0x8
    return value.toString(16)
  })
}

function ensureDeviceId(preferredId) {
  const stored = readKeychainValue(CONFIG.DEVICE_KEYCHAIN).trim()
  const deviceId = stored
      || String(preferredId || CONFIG.DEVICE_ID || "").trim()
      || generateDeviceId()

  if (!stored) {
    try {
      Keychain.set(CONFIG.DEVICE_KEYCHAIN, deviceId)
    } catch (e) {
      throw new Error("无法保存本机设备标识，请解锁 iPhone 后重试")
    }
  }

  CONFIG.DEVICE_ID = deviceId
  return deviceId
}

function loadAccountFromKeychain(preferredDeviceId) {
  const username = readKeychainValue(CONFIG.USERNAME_KEYCHAIN).trim()
  const password = readKeychainValue(CONFIG.PASSWORD_KEYCHAIN)
  const deviceId = readKeychainValue(CONFIG.DEVICE_KEYCHAIN).trim()

  if (username) {
    CONFIG.USERNAME = username
    // 兼容旧版四行快捷指令：本机尚无设备 ID 时优先迁移旧参数中的值。
    CONFIG.DEVICE_ID = ensureDeviceId(deviceId || preferredDeviceId)
  } else if (deviceId) {
    CONFIG.DEVICE_ID = deviceId
  }
  if (password) {
    CONFIG.PASSWORD = password
  }
}

/**
 * 把快捷指令传来的账号写入钥匙串
 *
 * 账号、密码或设备编号 有变化时，清掉旧登录 Token 和打卡快照。
 *
 * @param account 账号、密码、设备编号
 * @author Kai
 * @date 2026/11/23 18:25
 */
function saveAccountToKeychain(account) {
  const username = String(account && account.username || "").trim()
  const password = account && account.password != null ? String(account.password) : ""

  if (!username || !password) {
    throw new Error("账号、密码都要填")
  }

  // 设备 ID 属于本机安装实例：已有值始终复用，首次配置账号时才生成。
  // 旧版快捷指令传入的 deviceId 仅在本机尚无记录时用于迁移。
  const deviceId = ensureDeviceId(account && account.deviceId)
  const previousUser = readKeychainValue(CONFIG.USERNAME_KEYCHAIN)
  const previousPassword = readKeychainValue(CONFIG.PASSWORD_KEYCHAIN)
  const changed = previousUser !== username || previousPassword !== password

  Keychain.set(CONFIG.USERNAME_KEYCHAIN, username)
  Keychain.set(CONFIG.PASSWORD_KEYCHAIN, password)
  Keychain.set(CONFIG.DEVICE_KEYCHAIN, deviceId)
  CONFIG.USERNAME = username
  CONFIG.PASSWORD = password
  CONFIG.DEVICE_ID = deviceId

  if (changed) {
    clearStoredSession()
  }
}

/**
 * 清掉上一账号的登录 Token、打卡快照和考勤历史
 *
 * @author Kai
 * @date 2026/11/24 16:29
 */
function clearStoredSession() {
  try {
    Keychain.remove(CONFIG.TOKEN_KEYCHAIN)
  } catch (e) {
    // 没有旧 Token 时忽略
  }

  try {
    Keychain.remove(CONFIG.ATTENDANCE_CACHE_KEY)
  } catch (e) {
    // 没有旧快照时忽略
  }

  CONFIG.TOKEN = ""

    // 兼容旧版本按星期存放的数据，同时清除按日保存的历史。
    const { files, directory } = attendanceHistoryStorage()
    if (files.fileExists(directory)) {
        files.remove(directory)
    }

    for (let day = 0; day < 7; day++) {
        const key = weeklySnapshotKey(day)
        if (Keychain.contains(key)) {
            Keychain.remove(key)
        }
    }
}

/**
 * 读取钥匙串中的一项
 *
 * @param key 钥匙串键名
 * @return 已保存的文本；没有或读失败时返回空字符串
 * @author Kai
 * @date 2026/11/23 18:25
 */
function readKeychainValue(key) {
  try {
    if (Keychain.contains(key)) {
      return String(Keychain.get(key) || "")
    }
  } catch (e) {
    // 锁屏时钥匙串可能读不到
  }

  return ""
}

/**
 * 在 Scriptable 里填写账号并写入钥匙串
 *
 * @author Kai
 * @date 2026/11/23 18:25
 */
async function promptAndSaveAccount() {
  const alert = new Alert()
  alert.title = "设置账号"
  alert.message = "账号和密码保存在本机钥匙串；设备标识会自动生成。"
  alert.addTextField("账号", CONFIG.USERNAME || "")
  alert.addSecureTextField("密码", "")
  alert.addAction("保存")
  alert.addCancelAction("取消")

  if (await alert.presentAlert() !== 0) {
    return
  }

  try {
    saveAccountToKeychain({
      username: alert.textFieldValue(0),
      password: alert.textFieldValue(1) || CONFIG.PASSWORD
    })
    await presentMessage("设置账号", "账号已保存，设备标识已自动配置。换过账号后，下次刷新会重新登录。")
  } catch (e) {
    await presentMessage("设置账号", String(e && e.message ? e.message : e))
  }
}

/**
 * 弹出一句说明
 *
 * @param title 标题
 * @param message 说明
 * @author Kai
 * @date 2026/11/23 18:25
 */
async function presentMessage(title, message) {
  const alert = new Alert()
  alert.title = title
  alert.message = message
  alert.addAction("好")
  await alert.present()
}

/**
 * 拉取打卡数据、写入快照并生成小组件
 *
 * @param options 展示选项，family 指定预览尺寸，presentPreview 控制是否弹出预览
 * @author Kai
 * @date 2026/11/25 12:18
 */
async function runWidgetUpdate(options) {
  const presentPreview = !!(options && options.presentPreview)
  const workday = presentPreview ? await isChinaWorkday(now) : undefined
  const data = workday === false ? { ok: true, isRestDay: true } : await getAttendanceSummary()
  if (!presentPreview && !config.runsInWidget) return data
  const widget = await createWidget(data, options?.family, options?.style, options?.transparent, workday)
  if (config.runsInWidget) Script.setWidget(widget)

  if (presentPreview) {
    if (options?.family === "small") await widget.presentSmall()
    else if (options?.family === "extraLargePortrait" && typeof widget.presentExtraLargePortrait === "function") await widget.presentExtraLargePortrait()
    else if (options?.family === "large" || options?.family === "extraLargePortrait") await widget.presentLarge()
    else await widget.presentMedium()
  }
  return data
}


// ==================== 手动运行菜单 ====================

/**
 * 展示考勤工具和中号、大号预览入口。
 *
 * @author Kai
 * @date 2026/11/25 12:18
 */
async function showMainMenu() {
    try {
        if (args.queryParameters?.native === "1") await presentNativeAttendanceHistory(args.queryParameters?.month)
        else await presentAttendanceHistory(args.queryParameters?.month)
    } catch (e) {
        const alert = new Alert()
        alert.title = "管理页加载失败"
        alert.message = managementErrorText(e) + "\n可先使用下方原生入口。"
        alert.addAction("原生考勤管理（查看、设置、核查）")
        alert.addAction("设置账号")
        alert.addAction("预览中号组件")
        alert.addAction("预览大号组件")
        alert.addAction("系统诊断")
        alert.addAction("检查并更新脚本")
        alert.addAction("回滚上次更新")
        alert.addCancelAction("关闭")
        const index = await alert.presentSheet()
        if (index === 0) await presentNativeAttendanceHistory(args.queryParameters?.month)
        else if (index === 1) await promptAndSaveAccount()
        else if (index === 2) await runWidgetUpdate({presentPreview:true})
        else if (index === 3) await runWidgetUpdate({presentPreview:true,family:"large"})
        else if (index === 4) await handleDebug()
        else if (index === 5 || index === 6) {
            try {
                if (index === 5) await presentMaintenanceUpdate()
                else await presentMaintenanceRollback()
            } catch (error) { await presentMessage("维护操作失败", managementErrorText(error)) }
        }
    }
}


// ==================== 从代码仓库更新脚本 ====================

/**
 * 下载最新脚本并覆盖当前文件
 *
 * @author Kai
 * @date 2026/11/19 19:03
 */
async function handleUpdateScript() {
  let message = ""

  try {
    const changed = await updateScriptFromGit()
    message = changed
        ? "脚本已更新。退出后重新打开，小组件才会用新代码。"
        : "已经是最新版本。"
  } catch (e) {
    message = String(e && e.message ? e.message : e)
  }

  await notify(message.indexOf("已更新") !== -1 ? "打卡脚本" : "更新脚本", message)
  if (isCheckWorker || isLaunchedFromShortcut()) { Script.setShortcutOutput(message); return }

  const alert = new Alert()
  alert.title = "更新脚本"
  alert.message = message
  alert.addAction("好")
  await alert.present()
}

/**
 * 从公开仓库拉取脚本并写回当前文件
 *
 * @return 文件内容有变化时返回 true
 * @author Kai
 * @date 2026/11/24 15:37
 */
async function updateScriptFromGit(release) {
  const next = release || await fetchLatestAttendanceRelease()
  const fm = scriptFileManager()
  const entries = await readUpdateTargets(fm)
  const changed = entries.some(entry => entry.source !== next.source)
  if (changed) {
    await installAttendanceSources(fm, entries, entries.map(entry => ({path:entry.path,source:next.source})), true)
  }
  writeMaintenanceRecord("update", {at:new Date().toISOString(), version:sourceVersion(next.source),
    fingerprint:sourceFingerprint(next.source), commit:next.commit || null})
  return changed
}

function sourceVersion(code) {
  const match = /^const ATTENDANCE_VERSION = "([0-9.]+)"/m.exec(String(code || ""))
  return match ? match[1] : "未标记"
}

// Non-cryptographic identifier for comparing local copies, not a signature.
function sourceFingerprint(code) {
  let hash = 2166136261
  const str = String(code || "")
  for (let i = 0; i < str.length; i++) hash = Math.imul(hash ^ str.charCodeAt(i), 16777619)
  return (hash >>> 0).toString(16).padStart(8, "0") + "-" + str.length
}

async function fetchLatestAttendanceRelease() {
  let commit = null, note = ""
  try {
    const url = "https://api.github.com/repos/" + CONFIG.GITHUB_REPO + "/commits?sha=" +
      encodeURIComponent(CONFIG.GITHUB_REF) + "&path=" + encodeURIComponent(CONFIG.GITHUB_SCRIPT_PATH) + "&per_page=1"
    const req = new Request(url)
    req.timeoutInterval = 8
    req.headers = {"Accept":"application/vnd.github+json","User-Agent":"AttendanceHelper","Cache-Control":"no-cache"}
    const json = await req.loadJSON()
    const sha = json?.[0]?.sha
    if (/^[0-9a-f]{40}$/i.test(String(sha || ""))) {
      commit = sha
      note = String(json?.[0]?.commit?.message || "").split("\n")[0].slice(0,180)
    }
  } catch (_) {}
  const source = await downloadVerifiedAttendanceSource(CONFIG.GITHUB_REPO, commit || CONFIG.GITHUB_REF, CONFIG.GITHUB_SCRIPT_PATH)
  return {source,commit,note}
}

function updateTargetPaths(fm) {
  if (!module.filename) throw new Error("找不到当前脚本文件，无法写回")
  return [...new Set([module.filename,
    fm.joinPath(fm.documentsDirectory(),"AttendanceHelper.js"),
    fm.joinPath(fm.documentsDirectory(),"AttendanceCheck.js")])]
}

async function readUpdateTargets(fm) {
  const entries = []
  for (const path of updateTargetPaths(fm)) {
    let source = null
    if (fm.fileExists(path)) {
      await fm.downloadFileFromiCloud(path)
      source = fm.readString(path)
      if (typeof source !== "string") throw new Error("无法完整读取现有脚本，已停止更新")
    }
    entries.push({path,source})
  }
  return entries
}

function updateBackupLocation() {
  const fm = FileManager.local()
  const dir = fm.joinPath(fm.documentsDirectory(),"AttendanceMaintenance")
  return {fm,dir,path:fm.joinPath(dir,"previous-sources.json")}
}

function validateUpdateSource(source) {
  if (!isAttendanceScript(source)) throw new Error("脚本身份校验失败")
  const AsyncFunction = Object.getPrototypeOf(async function(){}).constructor
  new AsyncFunction(source)
}

async function installAttendanceSources(fm, previous, next, makeBackup) {
  if (previous.length !== next.length || previous.some((entry,i)=>entry.path!==next[i].path)) throw new Error("更新文件范围不一致")
  for (const entry of next) if (entry.source !== null) validateUpdateSource(entry.source)
  if (makeBackup) {
    const b = updateBackupLocation()
    if (!b.fm.fileExists(b.dir)) b.fm.createDirectory(b.dir,true)
    const payload = JSON.stringify({at:new Date().toISOString(),entries:previous})
    b.fm.writeString(b.path,payload)
    if (b.fm.readString(b.path)!==payload) throw new Error("备份校验失败，未修改脚本")
  }
  const touched = []
  try {
    for (let i=0;i<next.length;i++) {
      const entry=next[i]
      if (previous[i].source===entry.source) continue
      touched.push(i)
      if (entry.source===null) { if (fm.fileExists(entry.path)) fm.remove(entry.path) }
      else fm.writeString(entry.path,entry.source)
      if (entry.source===null ? fm.fileExists(entry.path) : fm.readString(entry.path)!==entry.source) throw new Error("写回校验失败")
    }
  } catch (_) {
    let restored=true
    for (const i of touched.reverse()) {
      try {
        const entry=previous[i]
        if (entry.source===null) { if (fm.fileExists(entry.path)) fm.remove(entry.path) }
        else fm.writeString(entry.path,entry.source)
        if (entry.source===null ? fm.fileExists(entry.path) : fm.readString(entry.path)!==entry.source) restored=false
      } catch (_) { restored=false }
    }
    throw new Error(restored ? "更新失败，已恢复更新前的脚本" : "更新失败，自动恢复不完整，请使用本地备份或重新运行安装器")
  }
}

async function rollbackAttendanceUpdate() {
  const b=updateBackupLocation()
  if (!b.fm.fileExists(b.path)) throw new Error("没有可回滚的本地备份")
  const backup=JSON.parse(b.fm.readString(b.path))
  const fm=scriptFileManager(), current=await readUpdateTargets(fm)
  if (!Array.isArray(backup.entries) || backup.entries.length!==current.length) throw new Error("备份与当前安装位置不一致")
  const previous=current.map(entry=>{
    const found=backup.entries.find(item=>item.path===entry.path)
    if (!found || (found.source!==null && typeof found.source!=="string")) throw new Error("备份无效")
    return {path:entry.path,source:found.source}
  })
  if (previous.find(entry=>entry.path===module.filename)?.source===null) throw new Error("备份缺少当前入口，已停止回滚")
  await installAttendanceSources(fm,current,previous,false)
  writeMaintenanceRecord("update",null)
}

async function presentMaintenanceUpdate() {
  const release=await fetchLatestAttendanceRelease()
  const entries=await readUpdateTargets(scriptFileManager())
  if (entries.every(entry=>entry.source===release.source)) {
    writeMaintenanceRecord("update",{at:new Date().toISOString(),version:sourceVersion(release.source),fingerprint:sourceFingerprint(release.source),commit:release.commit})
    await presentMessage("检查更新","两个脚本均为当前仓库版本："+sourceVersion(release.source))
    return false
  }
  const alert=new Alert()
  alert.title="发现可用更新"
  alert.message="当前运行：V"+ATTENDANCE_VERSION+"\n仓库版本："+sourceVersion(release.source)+
    "\n源码提交："+(release.commit ? release.commit.slice(0,12) : "未取得，使用分支下载")+
    (release.note ? "\n最近源码提交："+release.note : "")+
    "\n将备份并同步主脚本与检查脚本，账号及考勤数据不变。"
  alert.addAction("备份并更新")
  alert.addCancelAction("取消")
  if (await alert.presentAlert()!==0) return false
  await updateScriptFromGit(release)
  await presentMessage("更新完成","已校验写回，请完全退出后重新运行；如出现问题可在维护菜单回滚。")
  return true
}

async function presentMaintenanceRollback() {
  const alert=new Alert()
  alert.title="回滚上次更新"
  alert.message="恢复本机上次更新前的脚本源码，不修改账号、考勤快照和核查记录。"
  alert.addDestructiveAction("恢复上一版本")
  alert.addCancelAction("取消")
  if (await alert.presentAlert()!==0) return false
  await rollbackAttendanceUpdate()
  await presentMessage("回滚完成","请退出并重新运行脚本。")
  return true
}

async function downloadScriptSource() {
  return (await fetchLatestAttendanceRelease()).source
}

async function downloadVerifiedAttendanceSource(repo, ref, path) {
    const encodedPath = path.split("/").map(encodeURIComponent).join("/")
    const suffix = "?ref=" + encodeURIComponent(ref) + "&_update=" + Date.now()
    const sources = [
        {name:"GitHub Raw",url:"https://raw.githubusercontent.com/"+repo+"/"+encodeURIComponent(ref)+"/"+encodedPath+"?_update="+Date.now(),accept:"text/plain"},
        {name:"GitHub API",url:"https://api.github.com/repos/"+repo+"/contents/"+encodedPath+suffix,accept:"application/vnd.github.raw+json"}
    ]
    const errors=[]
    for (const source of sources) {
        try {
            const req=new Request(source.url)
            req.method="GET"
            req.timeoutInterval=20
            req.headers={"Accept":source.accept,"Cache-Control":"no-cache","User-Agent":"AttendanceHelper"}
            const raw=await req.loadString()
            const status=req.response?.statusCode||0
            if(status && status!==200) throw new Error("HTTP "+status)
            let code=String(raw||"").replace(/^\uFEFF/,"")
            // API 某些代理会忽略 raw Accept，返回标准 JSON/base64 文件对象。
            if(code.trimStart().startsWith("{")) {
                const obj=JSON.parse(code)
                if(obj.encoding!=="base64" || obj.path!==path || typeof obj.content!=="string") throw new Error("非预期的 API 文件响应")
                const decoded=Data.fromBase64String(obj.content.replace(/\s/g,""))
                if(!decoded) throw new Error("Base64 解码失败")
                code=decoded.toRawString().replace(/^\uFEFF/,"")
            }
            const valid=code.length>=500
                && /^\s*\/\*\s*\* Copyright \(c\) iGroup(?: China)?\./.test(code)
                && /^const CONFIG\s*=\s*\{/m.test(code)
                && /^async function fetchAttendance\(/m.test(code)
                && /^async function getAttendanceSummary\(/m.test(code)
                && /(?:^|\n)async function notify\(/.test(code)
            if(!valid) {
                const type=/^\s*</.test(code)?"HTML 网页":"非完整脚本"
                throw new Error(type+"，"+code.length+" 字符")
            }
            // 只编译，不执行，拒绝意外截断或语法错误的内容。
            const AsyncFunction=Object.getPrototypeOf(async function(){}).constructor
            new AsyncFunction(code)
            return code
        } catch(error) {
            errors.push(source.name+": "+String(error?.message||error).replace(/\s+/g," ").slice(0,160))
        }
    }
    throw new Error("下载验证失败，未覆盖现有脚本。\n"+errors.join("\n"))
}

/**
 * 用源码文件头和必要声明识别打卡脚本，正文可以包含页面模板
 *
 * @param code 下载到的文本
 * @return 可以写回时返回 true
 * @author Kai
 * @date 2026/11/24 17:02
 */
function isAttendanceScript(code) {
  if (!code || code.length < 500) {
    return false
  }

    return /^\s*\/\*\s*\* Copyright \(c\) iGroup(?: China)?\./.test(code) &&
        /^const CONFIG = \{/m.test(code) &&
        /^async function fetchAttendance\(/m.test(code) &&
        /^async function getAttendanceSummary\(/m.test(code)
}

/**
 * 按脚本实际所在位置选择 iCloud 或本机文件
 *
 * @return Scriptable 文件管理器
 * @author Kai
 * @date 2026/11/19 19:03
 */
function scriptFileManager() {
  const path = module.filename || ""

  if (path.indexOf("iCloud") !== -1) {
    return FileManager.iCloud()
  }

  return FileManager.local()
}


// ==================== 请求打卡接口 ====================

/**
 * 读取当前可用的登录 Token
 *
 * 空白 Token 视为没有登录。拼进请求头会变成 "Bearer "，
 * 网关会回 500「系统暂时不可访问」，而不是要求重新登录。
 *
 * @return 钥匙串中的 Token；没有时返回配置里的初始 Token
 * @author Kai
 * @date 2026/11/23 18:56
 */
function readStoredToken() {
  try {
    if (Keychain.contains(CONFIG.TOKEN_KEYCHAIN)) {
      const saved = String(Keychain.get(CONFIG.TOKEN_KEYCHAIN) || "").trim()
      if (saved) {
        return saved
      }
    }
  } catch (e) {
    // 锁屏时钥匙串可能读不到，继续用配置里的 Token
  }

  return String(CONFIG.TOKEN || "").trim()
}

/**
 * 保存新登录 Token
 *
 * @param token 登录接口返回的 Bearer Token
 * @author Kai
 * @date 2026/11/19 18:57
 */
function writeStoredToken(token) {
  CONFIG.TOKEN = token

  try {
    Keychain.set(CONFIG.TOKEN_KEYCHAIN, token)
  } catch (e) {
    // 写不进钥匙串时，本次运行仍使用内存中的新 Token
  }
}

/**
 * 判断这次失败是不是 Token 过期或失效
 *
 * @param statusCode HTTP 状态码
 * @param json 接口 JSON；没有响应体时传 null
 * @param message 异常文案
 * @return 需要重新登录时返回 true
 * @author Kai
 * @date 2026/11/19 18:57
 */
function isAuthFailure(statusCode, json, message) {
  const code = json && json.code !== undefined && json.code !== null
      ? Number(json.code)
      : null
  const text = String(
      (json && (json.msg || json.message)) || message || ""
  )

  if (statusCode === 401 || code === 401 || code === 999999 || code === 999998 || code === 999997 || code === 999996) {
    return true
  }

  return /access token|token expired|invalid access token|登录状态已?失效|请重新登录/i.test(text)
}

/**
 * 组装登录失效错误，带上业务码供后续决定是选团队还是重新登录
 *
 * @param json 接口 JSON
 * @param message 异常文案
 * @param statusCode HTTP 状态码
 * @return 带 authFailure 标记的错误
 * @author Kai
 * @date 2026/11/19 20:34
 */
function makeAuthError(json, message, statusCode) {
  const err = new Error((json && (json.msg || json.message)) || message || "登录已失效")
  err.authFailure = true
  err.authCode = json && json.code !== undefined && json.code !== null
      ? Number(json.code)
      : (statusCode === 401 ? 401 : 0)
  return err
}

/**
 * 拉取一天的打卡数据
 *
 * 没有 Token 时不发请求。空的 Authorization 会被网关说成系统不可用，
 * 调用方会因此跳过账号登录。
 *
 * @param token Bearer Token，不要带 Bearer 前缀
 * @param dateKey 要查询的考勤业务日期，格式为 yyyy-MM-dd
 * @return 打卡接口 JSON
 * @author Kai
 * @date 2026/11/24 16:26
 */
async function requestAttendance(token, dateKey) {
  const accessToken = String(token || "").trim()
  if (!accessToken) {
    throw makeAuthError(null, "还没有登录", 401)
  }

  // 时间戳避免系统把 GET 打卡结果缓存成旧的下班卡
  const url =
      `${CONFIG.API_BASE}?date=${encodeURIComponent(dateKey)}` +
      `&ID=${encodeURIComponent(CONFIG.ID)}` +
      `&_cb=${Date.now()}`

  const req = new Request(url)
  req.method = "GET"
  req.timeoutInterval = 15

  req.headers = {
    "Authorization": "Bearer " + accessToken,
    "UNI-Request-Source": "1",
    "terminal": "1",
    "appNo": "__UNI__89A1A02",
    "Accept-Language": "zh-CN,zh-Hans;q=0.9",
    "Accept": "*/*",
    "deviceid": CONFIG.DEVICE_ID,
    "versionCode": "1986",
    "User-Agent": "Mozilla/5.0 (iPhone; CPU iPhone OS 18_7 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Mobile/15E148 Html5Plus/1.0 (Immersed/47) uni-app",
    "Cache-Control": "no-cache, no-store, must-revalidate",
    "Pragma": "no-cache"
  }

  let text = ""
  let statusCode = 0

  try {
    text = await req.loadString()
    statusCode = req.response ? req.response.statusCode : 0
  } catch (e) {
    statusCode = req.response ? req.response.statusCode : 0
    const message = String(e && e.message ? e.message : e)
    if (isAuthFailure(statusCode, null, message)) {
      throw makeAuthError(null, message, statusCode)
    }
    throw new Error(message || "网络请求失败")
  }

  let json = null
  try {
    json = JSON.parse(text)
  } catch (e) {
    json = null
  }

  if (!json) {
    throw new Error("接口无返回")
  }

  if (isAuthFailure(statusCode, json, "")) {
    throw makeAuthError(json, "", statusCode)
  }

  if (
      json.code !== undefined &&
      json.code !== null &&
      Number(json.code) !== 0 &&
      Number(json.code) !== 200
  ) {
    throw new Error(json.message || json.msg || `接口异常：${json.code}`)
  }

  return json
}

/**
 * 登录、发短信、验证码登录共用的请求头
 *
 * @param extra 额外请求头
 * @return 请求头
 * @author Kai
 * @date 2026/11/24 14:50
 */
function openLoginHeaders(extra) {
  return Object.assign({
    "Accept": "application/json, text/plain, */*",
    "Content-Type": "application/json",
    "Authorization": CONFIG.LOGIN_BASIC,
    "deviceid": CONFIG.DEVICE_ID,
    "STN-PhoneType": "Iphone",
    "devicename": "unknow 0",
    "terminal": "2",
    "User-Agent": "Mozilla/5.0 (iPhone; CPU iPhone OS 18_7 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Mobile/15E148 Html5Plus/1.0 (Immersed/47) uni-app"
  }, extra || {})
}

/**
 * 弹出与网页相同的滑块，取出发短信用的参数
 *
 * @return captchaVerifyParam
 * @author Kai
 * @date 2026/11/24 14:50
 */
async function collectCaptchaParam() {
  if (config.runsInWidget || isCheckWorker || isLaunchedFromShortcut() || quietForegroundCheck) {
    throw new Error("新设备需要安全验证，请手动打开 AttendanceHelper 并同步考勤")
  }

  const html = `<!DOCTYPE html>
<html>
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<script>
window.AliyunCaptchaConfig={region:"cn",prefix:"1jgloq"};
</script>
<script src="https://o.alicdn.com/captcha-frontend/aliyunCaptcha/AliyunCaptcha.js"></script>
</head>
<body style="font-family:-apple-system,sans-serif;padding:16px;">
<p>请完成下方验证。通过后关闭此页，脚本会发送短信验证码。</p>
<div id="captcha-element"></div>
<button id="captcha-button" style="display:none"></button>
<p id="done"></p>
<script>
window.__captchaParam="";
function boot(){
  if(!window.initAliyunCaptcha){setTimeout(boot,200);return;}
  initAliyunCaptcha({
    SceneId:"1w0ysb3s",
    mode:"embed",
    element:"#captcha-element",
    button:"#captcha-button",
    success:function(value){
      window.__captchaParam=String(value||"");
      var done=document.getElementById("done");
      if(done){done.textContent="验证通过，请关闭此页";}
    },
    fail:function(){},
    getInstance:function(){
      var timer=setInterval(function(){
        var body=document.getElementById("aliyunCaptcha-captcha-body");
        if(!body){return;}
        body.dispatchEvent(new Event("click"));
        clearInterval(timer);
      },200);
    }
  });
}
boot();
</script>
</body>
</html>`

  const view = new WebView()
  await view.loadHTML(html, "https://www.hikiot.com/")
  await view.present()
  const value = await view.evaluateJavaScript("window.__captchaParam")
  return String(value || "").trim()
}

/**
 * 向登录手机发送新设备验证码
 *
 * @param captchaParam 滑块返回的 captchaVerifyParam
 * @author Kai
 * @date 2026/11/24 14:50
 */
async function sendLoginSms(captchaParam) {
  const req = new Request(CONFIG.SEND_MESSAGE_URL)
  req.method = "POST"
  req.timeoutInterval = 15
  req.body = JSON.stringify({
    phone: CONFIG.USERNAME,
    captchaVerifyParam: captchaParam
  })
  req.headers = openLoginHeaders()
  const json = await readLoginJson(req)
  if (!json || Number(json.code) !== 0) {
    throw new Error((json && (json.msg || json.message)) || "发送验证码失败")
  }
}

/**
 * 让用户填写短信验证码
 *
 * @return 6 位数字验证码
 * @author Kai
 * @date 2026/11/24 14:50
 */
async function askSmsCode() {
  const alert = new Alert()
  alert.title = "新设备安全验证"
  alert.message = "验证码已发送到登录手机，请输入 6 位短信验证码"
  alert.addTextField("6 位验证码")
  alert.addAction("验证")
  alert.addCancelAction("取消")
  if (await alert.presentAlert() !== 0) {
    throw new Error("已取消新设备验证")
  }
  const code = String(alert.textFieldValue(0) || "").replace(/\D/g, "")
  if (code.length !== 6) {
    throw new Error("没有填写 6 位短信验证码")
  }
  return code
}

/**
 * 提交短信验证码，换取新设备的登录 Token
 *
 * @param smsCode 6 位短信验证码
 * @return Bearer Token
 * @author Kai
 * @date 2026/11/24 14:50
 */
async function codeLogin(smsCode) {
  const req = new Request(CONFIG.CODE_LOGIN_URL)
  req.method = "POST"
  req.timeoutInterval = 15
  req.body = JSON.stringify({
    phone: CONFIG.USERNAME,
    code: smsCode,
    isAuto: false
  })
  req.headers = openLoginHeaders({"login-source": "link-web"})
  const json = await readLoginJson(req)
  const token = json && json.data ? json.data.token : ""
  if (!json || Number(json.code) !== 0 || !token) {
    throw new Error((json && (json.msg || json.message)) || "设备验证失败")
  }
  return token
}

/**
 * 读取登录相关接口的 JSON
 *
 * @param req 已填好地址和请求头的 Request
 * @return 接口 JSON；解析失败时返回 null
 * @author Kai
 * @date 2026/11/24 14:50
 */
async function readLoginJson(req) {
  const text = await req.loadString()
  try {
    return JSON.parse(text)
  } catch (e) {
    return null
  }
}

/**
 * 未登记设备时完成滑块、发短信和验证码登录
 *
 * @return 新的 Bearer Token
 * @author Kai
 * @date 2026/11/24 14:50
 */
async function verifyNewDevice() {
  if (!CONFIG.USERNAME) {
    throw new Error("新设备需要短信验证，但没有登录手机号")
  }
  const captchaParam = await collectCaptchaParam()
  if (!captchaParam) {
    throw new Error("已取消新设备验证")
  }
  await sendLoginSms(captchaParam)
  const smsCode = await askSmsCode()
  return codeLogin(smsCode)
}

/**
 * 用账号密码登录并保存新 Token
 *
 * @return 新的 Bearer Token
 * @author Kai
 * @date 2026/11/19 18:57
 */
async function refreshAccessToken() {
  if (!CONFIG.USERNAME || !CONFIG.PASSWORD) {
    throw new Error("缺少账号或密码，无法更新 Token")
  }

  const req = new Request(CONFIG.LOGIN_URL)
  req.method = "POST"
  req.timeoutInterval = 15
  req.body = JSON.stringify({
    username: CONFIG.USERNAME,
    password: encryptLoginPassword(CONFIG.PASSWORD),
    isAuto: false
  })
  req.headers = openLoginHeaders({"login-source": "link-web"})

  const text = await req.loadString()
  let json = null
  try {
    json = JSON.parse(text)
  } catch (e) {
    json = null
  }

  if (json && Number(json.code) === CONFIG.NEW_DEVICE_CODE) {
    const verified = await verifyNewDevice()
    writeStoredToken(verified)
    await selectCurrentTeam(verified)
    return verified
  }

  const token = json && json.data ? json.data.token : ""
  if (!json || Number(json.code) !== 0 || !token) {
    throw new Error((json && (json.msg || json.message)) || "更新 Token 失败")
  }

  writeStoredToken(token)
  await selectCurrentTeam(token)
  return token
}

/**
 * 携带登录 Token 请求账号或团队接口
 *
 * @param url 接口地址
 * @param method GET 或 POST
 * @param token Bearer Token
 * @param body POST 请求体；GET 时不传
 * @return 接口 JSON
 * @author Kai
 * @date 2026/11/19 20:34
 */
async function authorizedJson(url, method, token, body) {
  const req = new Request(url)
  req.method = method
  req.timeoutInterval = 15
  if (body) {
    req.body = JSON.stringify(body)
  }
  req.headers = {
    "Accept": "application/json, text/plain, */*",
    "Content-Type": "application/json",
    "Authorization": "Bearer " + token,
    "deviceid": CONFIG.DEVICE_ID,
    "terminal": "2",
    "STN-PhoneType": "Iphone",
    "devicename": "unknow 0"
  }

  let text = ""
  let statusCode = 0

  try {
    text = await req.loadString()
    statusCode = req.response ? req.response.statusCode : 0
  } catch (e) {
    statusCode = req.response ? req.response.statusCode : 0
    const message = String(e && e.message ? e.message : e)
    if (isAuthFailure(statusCode, null, message)) {
      throw makeAuthError(null, message, statusCode)
    }
    throw new Error(message || "网络请求失败")
  }

  let json = null
  try {
    json = JSON.parse(text)
  } catch (e) {
    json = null
  }

  if (isAuthFailure(statusCode, json, "")) {
    throw makeAuthError(json, "", statusCode)
  }

  if (!json || (json.code !== undefined && json.code !== null && Number(json.code) !== 0 && Number(json.code) !== 200)) {
    throw new Error((json && (json.msg || json.message)) || "请求失败")
  }

  return json
}

/**
 * 登录后进入团队。未选团队时打卡接口会提示登录状态已失效
 *
 * @param token 刚登录得到的 Bearer Token
 * @return 进入的团队编号
 * @author Kai
 * @date 2026/11/19 20:34
 */
async function selectCurrentTeam(token) {
  const detail = await authorizedJson(CONFIG.ACCOUNT_DETAIL_URL, "GET", token)
  const data = detail.data || {}
  const teams = Array.isArray(data.teamInfoList) ? data.teamInfoList : []
  let teamNo = CONFIG.TEAM_NO || data.onLineTeamNo || ""

  if (!teamNo && teams.length > 0) {
    teamNo = teams[0].teamNo || ""
  }

  if (!teamNo) {
    throw new Error("登录成功，但没有可进入的团队")
  }

  await authorizedJson(CONFIG.TEAM_CHANGE_URL, "POST", token, {
    teamNo: teamNo,
    terminal: 2
  })

  return teamNo
}

/**
 * 获取打卡数据。没有 Token 或 Token 失效时，用账号登录一次再拉
 *
 * 快捷指令写入新账号会清掉旧 Token。这时要先登录，不能先打卡。
 *
 * @param dateKey 要查询的考勤业务日期，格式为 yyyy-MM-dd
 * @return 打卡接口 JSON
 * @author Kai
 * @date 2026/11/24 16:26
 */
async function fetchAttendance(dateKey) {
  let token = readStoredToken()

  try {
    return await requestAttendance(token, dateKey)
  } catch (e) {
    if (!e || !e.authFailure) {
      throw e
    }

    // 999999 表示 Token 还在，但这次登录还没进入团队
    if (Number(e.authCode) === 999999 && token) {
      try {
        await selectCurrentTeam(token)
        return await requestAttendance(token, dateKey)
      } catch (teamError) {
        if (!teamError || !teamError.authFailure) {
          throw teamError
        }
      }
    }
  }

  token = await refreshAccessToken()
  return await requestAttendance(token, dateKey)
}


// ==================== 登录密码加密 ====================
// 与网页登录页一致：AES-256-CBC、PKCS7，只对密文做 Base64。
// LOGIN_AES_KEY、LOGIN_AES_IV、AES_SBOX、AES_RCON 已在主入口前赋值。

/**
 * 把登录密码加密成网页登录接口要的密文
 *
 * @param plainText 登录密码明文
 * @return Base64 密文
 * @author Kai
 * @date 2026/11/19 18:57
 */
function encryptLoginPassword(plainText) {
  const key = utf8Bytes(LOGIN_AES_KEY)
  const iv = utf8Bytes(LOGIN_AES_IV)
  const encrypted = aesCbcEncrypt(pkcs7Pad(utf8Bytes(plainText)), key, iv)
  return base64Encode(encrypted)
}

/**
 * 字符串转 UTF-8 字节
 *
 * @param str 原文
 * @return 字节数组
 * @author Kai
 * @date 2026/11/19 18:57
 */
function utf8Bytes(str) {
  const out = []

  for (let i = 0; i < str.length; i++) {
    const c = str.charCodeAt(i)

    if (c < 0x80) {
      out.push(c)
    } else if (c < 0x800) {
      out.push(0xc0 | (c >> 6), 0x80 | (c & 0x3f))
    } else {
      out.push(
          0xe0 | (c >> 12),
          0x80 | ((c >> 6) & 0x3f),
          0x80 | (c & 0x3f)
      )
    }
  }

  return out
}

/**
 * PKCS7 填充到 16 字节整数倍
 *
 * @param bytes 原字节
 * @return 填充后的字节
 * @author Kai
 * @date 2026/11/19 18:57
 */
function pkcs7Pad(bytes) {
  const pad = 16 - (bytes.length % 16)
  const out = bytes.slice()

  for (let i = 0; i < pad; i++) {
    out.push(pad)
  }

  return out
}

/**
 * 字节数组转 Base64
 *
 * @param bytes 字节数组
 * @return Base64 字符串
 * @author Kai
 * @date 2026/11/19 18:57
 */
function base64Encode(bytes) {
  const table = "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/"
  let out = ""

  for (let i = 0; i < bytes.length; i += 3) {
    const b0 = bytes[i]
    const b1 = i + 1 < bytes.length ? bytes[i + 1] : 0
    const b2 = i + 2 < bytes.length ? bytes[i + 2] : 0
    const n = (b0 << 16) | (b1 << 8) | b2

    out += table[(n >> 18) & 63]
    out += table[(n >> 12) & 63]
    out += i + 1 < bytes.length ? table[(n >> 6) & 63] : "="
    out += i + 2 < bytes.length ? table[n & 63] : "="
  }

  return out
}

/**
 * GF(2^8) 乘法
 *
 * @param a 乘数
 * @param b 乘数
 * @return 乘积
 * @author Kai
 * @date 2026/11/19 18:57
 */
function aesMul(a, b) {
  let product = 0

  for (let i = 0; i < 8; i++) {
    if (b & 1) {
      product ^= a
    }

    const hi = a & 0x80
    a = (a << 1) & 0xff

    if (hi) {
      a ^= 0x1b
    }

    b >>= 1
  }

  return product & 0xff
}

/**
 * AES 字节代换
 *
 * @param word 4 字节
 * @return 代换后的 4 字节
 * @author Kai
 * @date 2026/11/19 18:57
 */
function aesSubWord(word) {
  return [AES_SBOX[word[0]], AES_SBOX[word[1]], AES_SBOX[word[2]], AES_SBOX[word[3]]]
}

/**
 * AES 字循环
 *
 * @param word 4 字节
 * @return 循环后的 4 字节
 * @author Kai
 * @date 2026/11/19 18:57
 */
function aesRotWord(word) {
  return [word[1], word[2], word[3], word[0]]
}

/**
 * 扩展 AES-256 轮密钥
 *
 * @param key 32 字节密钥
 * @return 60 个 4 字节轮密钥字
 * @author Kai
 * @date 2026/11/19 18:57
 */
function aesExpandKey(key) {
  const keyWords = 8
  const words = new Array(60)

  for (let i = 0; i < keyWords; i++) {
    words[i] = [key[4 * i], key[4 * i + 1], key[4 * i + 2], key[4 * i + 3]]
  }

  for (let i = keyWords; i < words.length; i++) {
    let temp = words[i - 1].slice()

    if (i % keyWords === 0) {
      temp = aesSubWord(aesRotWord(temp))
      temp[0] ^= AES_RCON[i / keyWords]
    } else if (i % keyWords === 4) {
      temp = aesSubWord(temp)
    }

    const prev = words[i - keyWords]
    words[i] = [
      prev[0] ^ temp[0],
      prev[1] ^ temp[1],
      prev[2] ^ temp[2],
      prev[3] ^ temp[3]
    ]
  }

  return words
}

/**
 * 轮密钥加
 *
 * @param state 16 字节状态
 * @param words 轮密钥
 * @param round 轮次
 * @author Kai
 * @date 2026/11/19 18:57
 */
function aesAddRoundKey(state, words, round) {
  for (let col = 0; col < 4; col++) {
    const word = words[round * 4 + col]

    for (let row = 0; row < 4; row++) {
      state[row + 4 * col] ^= word[row]
    }
  }
}

/**
 * 状态字节代换
 *
 * @param state 16 字节状态
 * @author Kai
 * @date 2026/11/19 18:57
 */
function aesSubBytes(state) {
  for (let i = 0; i < 16; i++) {
    state[i] = AES_SBOX[state[i]]
  }
}

/**
 * 行移位
 *
 * @param state 16 字节状态
 * @author Kai
 * @date 2026/11/19 18:57
 */
function aesShiftRows(state) {
  const snapshot = state.slice()

  for (let row = 1; row < 4; row++) {
    for (let col = 0; col < 4; col++) {
      state[row + 4 * col] = snapshot[row + 4 * ((col + row) % 4)]
    }
  }
}

/**
 * 列混合
 *
 * @param state 16 字节状态
 * @author Kai
 * @date 2026/11/19 18:57
 */
function aesMixColumns(state) {
  for (let col = 0; col < 4; col++) {
    const index = 4 * col
    const a0 = state[index]
    const a1 = state[index + 1]
    const a2 = state[index + 2]
    const a3 = state[index + 3]

    state[index] = aesMul(a0, 2) ^ aesMul(a1, 3) ^ a2 ^ a3
    state[index + 1] = a0 ^ aesMul(a1, 2) ^ aesMul(a2, 3) ^ a3
    state[index + 2] = a0 ^ a1 ^ aesMul(a2, 2) ^ aesMul(a3, 3)
    state[index + 3] = aesMul(a0, 3) ^ a1 ^ a2 ^ aesMul(a3, 2)
  }
}

/**
 * 加密一个 16 字节分组
 *
 * @param block 16 字节明文分组
 * @param words 轮密钥
 * @return 16 字节密文分组
 * @author Kai
 * @date 2026/11/19 18:57
 */
function aesEncryptBlock(block, words) {
  const state = block.slice()
  const rounds = 14

  aesAddRoundKey(state, words, 0)

  for (let round = 1; round < rounds; round++) {
    aesSubBytes(state)
    aesShiftRows(state)
    aesMixColumns(state)
    aesAddRoundKey(state, words, round)
  }

  aesSubBytes(state)
  aesShiftRows(state)
  aesAddRoundKey(state, words, rounds)

  return state
}

/**
 * AES-256-CBC 加密
 *
 * @param data 已填充的明文字节
 * @param key 32 字节密钥
 * @param iv 16 字节初始向量
 * @return 密文字节
 * @author Kai
 * @date 2026/11/19 18:57
 */
function aesCbcEncrypt(data, key, iv) {
  const words = aesExpandKey(key)
  const out = []
  let prev = iv.slice()

  for (let offset = 0; offset < data.length; offset += 16) {
    const block = []

    for (let i = 0; i < 16; i++) {
      block[i] = data[offset + i] ^ prev[i]
    }

    prev = aesEncryptBlock(block, words)

    for (let i = 0; i < 16; i++) {
      out.push(prev[i])
    }
  }

  return out
}


// ==================== 获取打卡摘要 ====================

/**
 * 查询并保存指定业务日期的考勤摘要，默认查询今天
 *
 * @param day 查询日，按手机本地日期处理
 * @return 考勤摘要或查询失败原因
 * @author Kai
 * @date 2026/11/24 16:26
 */
async function getAttendanceSummary(day = new Date()) {
  now = new Date()
  const dateKey = formatDateKey(day)
  try {
    const raw = await fetchAttendance(dateKey)
    now = new Date()
    const data = normalizeAttendanceData(raw, dateKey)

    // 历史接口若明确返回其他业务日期，不能把那天的考勤保存到查询日。
    if (dateKey !== formatDateKey(now)
        && String(data.date).replace(/\//g, "-").slice(0, 10) !== dateKey) {
      throw new Error("考勤返回日期与查询日期不一致")
    }

    if (data.ok) {
      data.snapshotUpdatedAt = new Date().toISOString()
      saveAttendanceSnapshot(data, day)
      if (data.hasOutRecord) {
        try {
          if (data.targetReached && Keychain.contains(missedCheckoutKey(dateKey))) Keychain.remove(missedCheckoutKey(dateKey))
          if (dateKey === formatDateKey(now)) await Notification.removePending(["attendance-helper-checkout-due", "attendance-helper-upcoming-work"])
        } catch (_) {}
      }
      if(dateKey===formatDateKey(now) && ((data.hasOutRecord && data.targetReached)||confirmedMissedCheckout(dateKey))) {clearCheckoutSnooze(); await cancelCheckoutEscalation()}
      // Only a successful live query can announce completion; historical queries and cached data cannot.
      await notifyCheckoutSuccessOnce(data, dateKey)
    }
    recordAttendanceSync(dateKey,data)

    return data
  } catch (e) {
    recordAttendanceSync(dateKey,null,e)
    return {
      ok: false,
      error: String(e && e.message ? e.message : e)
    }
  }
}

/**
 * 保存小组件展示所需字段，不保存完整原始响应
 *
 * @param data 标准化打卡摘要
 * @param day 快照对应的考勤业务日期
 * @author Kai
 * @date 2026/11/25 10:53
 */
function saveAttendanceSnapshot(data, day) {
  if (!data || !data.ok) {
    return
  }

  const snapshot = {
    savedAt: data.snapshotUpdatedAt || new Date().toISOString(),
    date: formatDateKey(day),
    personName: data.personName || "",
    orgName: data.orgName || "",
    shiftName: data.shiftName || "",
    inTime: data.inTime ? data.inTime.toISOString() : null,
    // 只保存当天已经通过下班卡判定的时间，不把临时离场刷脸留到次日误判。
    latestOutTime: data.latestOutTime ? data.latestOutTime.toISOString() : null,
    offClocked: data.offClocked == null ? null : data.offClocked,
    inStatusDesc: data.inStatusDesc || "",
    outStatusDesc: data.outSwipeStatus || ""
  }

  try {
    // 历史补查不覆盖当天小组件的离线快照。
    if (snapshot.date === formatDateKey(now)) {
      Keychain.set(CONFIG.ATTENDANCE_CACHE_KEY, JSON.stringify(snapshot))
    }
  } catch (e) {
    // 缓存失败不影响这次真实查询
  }

    try {
        // 完整日期作为文件名，跨周仍可复用同一天的记录。
        const { files, directory } = attendanceHistoryStorage()
        if (!files.fileExists(directory)) {
            files.createDirectory(directory, true)
        }
        files.writeString(files.joinPath(directory, snapshot.date + ".json"), JSON.stringify({
            ...snapshot,
            owner: CONFIG.USERNAME
        }))
    } catch (e) {
        // 锁屏或文件暂不可用时仍返回接口结果。
    }
}

/**
 * 小组件读取今天的快照，并按本次运行时刻重算工时
 *
 * @return 打卡摘要。没有今天的快照时 ok 为 false
 * @author Kai
 * @date 2026/11/19 20:50
 */
function loadCachedAttendanceSummary() {
  try {
    if (!Keychain.contains(CONFIG.ATTENDANCE_CACHE_KEY)) {
      return {
        ok: false,
        cacheMiss: true,
        error: "暂无缓存，请运行“更新打卡小组件”"
      }
    }

    const snapshot = JSON.parse(Keychain.get(CONFIG.ATTENDANCE_CACHE_KEY))
    if (!snapshot || !snapshot.date) {
      return {
        ok: false,
        cacheMiss: true,
        error: "本地缓存无效，请运行“更新打卡小组件”"
      }
    }

    const snapshotDate = String(snapshot.date).split("/").join("-").slice(0, 10)
    if (snapshotDate !== formatDateKey(now)) {
      return {
        ok: false,
        cacheMiss: true,
        error: "缓存日期为 " + snapshot.date + "，请触发一次更新"
      }
    }

    const raw = {
      date: snapshotDate,
      personName: snapshot.personName || "",
      orgName: snapshot.orgName || "",
      shiftName: snapshot.shiftName || "",
      clockInTime: snapshot.inTime || null,
      clockOffTime: snapshot.latestOutTime || null,
      inStatusDesc: snapshot.inStatusDesc || "",
      offClocked: snapshot.offClocked,
      outStatusDesc: snapshot.outStatusDesc || ""
    }

    const data = normalizeAttendanceData(raw)
    if (data.ok) {
      data.snapshotUpdatedAt = snapshot.savedAt || null
      data.isCached = true
    }
    return data
  } catch (e) {
    return {
      ok: false,
      cacheMiss: true,
      error: "读取本地缓存失败：" + String(e && e.message ? e.message : e)
    }
  }
}

/**
 * 快照写入时间，显示成小时和分钟
 *
 * @param data 打卡摘要
 * @return 时间文本
 * @author Kai
 * @date 2026/11/19 20:50
 */
function getSnapshotUpdatedText(data) {
  if (!data || !data.snapshotUpdatedAt) {
    return "--"
  }

  const date = new Date(data.snapshotUpdatedAt)
  return isNaN(date.getTime()) ? "--" : formatTime(date)
}


// ==================== 解析接口数据 ====================

/**
 * 判断离场刷脸是否可用于考勤结算
 *
 * @param inTime 首张上班卡时间
 * @param outTime 接口返回的离场刷脸时间
 * @param today 是否为今天的考勤
 * @return 可用于结算的下班卡时间或 null
 * @author Kai
 * @date 2026/11/25 10:52
 */
function calculateFlexibleAttendance(inTime, outTime, requiredMs = CONFIG.TARGET_HOURS * 3600000) {
    if (!inTime || !Number.isFinite(inTime.getTime())) {
        return {
            lateMinutes: 0,
            earlyMinutes: 0,
            workDeficitMinutes: 0,
            expectedCheckoutTime: null
        }
    }

    const targetTime = new Date(inTime.getTime() + Math.max(0, Number(requiredMs) || 0))
    const coreStart = clockOn(inTime, CONFIG.CORE_START)
    const coreEnd = clockOn(inTime, CONFIG.CORE_END)
    // 9 小时目标与核心时间同时生效：早到也不能早于核心时间结束离岗。
    const expectedCheckoutTime = new Date(Math.max(targetTime.getTime(), coreEnd.getTime()))
    const lateMinutes = inTime.getTime() > coreStart.getTime()
        ? Math.ceil((inTime.getTime() - coreStart.getTime()) / 60000)
        : 0
    const validOut = outTime && Number.isFinite(outTime.getTime()) && outTime >= inTime
    const earlyMinutes = validOut && outTime.getTime() < expectedCheckoutTime.getTime()
        ? Math.ceil((expectedCheckoutTime.getTime() - outTime.getTime()) / 60000)
        : 0
    const workDeficitMinutes = validOut && outTime.getTime() < targetTime.getTime()
        ? Math.ceil((targetTime.getTime() - outTime.getTime()) / 60000)
        : 0

    return { lateMinutes, earlyMinutes, workDeficitMinutes, expectedCheckoutTime }
}

function attendanceStatusLabel(data) {
    if (!data) return ""
    const dataDate = String(data.date || "").replace(/\//g, "-").slice(0, 10)
    if (dataDate && dataDate === formatDateKey(now) && todayNormalReview()) return ""

    const lateMinutes = Math.max(0, Number(data.lateMinutes) || 0)
    const earlyMinutes = Math.max(0, Number(data.earlyMinutes) || 0)
    const workDeficitMinutes = Math.max(0, Number(data.workDeficitMinutes) || 0)
    const parts = []
    if (lateMinutes > 0) parts.push("迟到 " + formatRemainText(lateMinutes))
    if (earlyMinutes > 0) parts.push("早退 " + formatRemainText(earlyMinutes))
    else if (data.hasOutRecord && workDeficitMinutes > 0) parts.push("工时不足 " + formatRemainText(workDeficitMinutes))
    return parts.join(" · ")
}

/**
 * 判断离场刷脸是否可用于考勤结算
 *
 * @param inTime 首张上班卡时间
 * @param outTime 接口返回的离场刷脸时间
 * @param today 是否为今天的考勤
 * @param offClocked 接口明确标记的下班卡状态
 * @return 可用于结算的下班卡时间或 null
 * @author Kai
 * @date 2026/12/16
 */
function resolveAttendanceCheckout(inTime, outTime, today, offClocked) {
    if (!outTime) return null
    if (!today || !inTime) return outTime
    if (outTime.getTime() > now.getTime() || outTime.getTime() < inTime.getTime()) return null

    // offClocked 不能单独证明已经完成最终下班打卡：部分考勤响应会在工作中
    // 返回临时离场刷脸时间。当天只有达到至少 9 小时的记录才纳入下班结算，
    // 避免把中途离场记录误报成早退。更早的真实下班记录由次日历史工卡复核。
    const minimumCheckoutTime = inTime.getTime() + CONFIG.TARGET_HOURS * 3600000
    return outTime.getTime() >= minimumCheckoutTime ? outTime : null
}

/**
 * 解析考勤响应，使用查询日补全只含时分秒的打卡时间
 *
 * @param raw 考勤接口响应或缓存还原的数据
 * @param dateHint 响应没有业务日期时使用的日期，格式为 yyyy-MM-dd
 * @return 标准化考勤摘要
 * @author Kai
 * @date 2026/11/25 10:52
 */
function normalizeAttendanceData(raw, dateHint = formatDateKey(now)) {
  const payload = unwrapPayload(raw)
  const root = payload || raw || {}

  const personName = deepPick(root, [
    "personName",
    "userName",
    "employeeName",
    "name",
    "realName"
  ])

  const orgName = deepPick(root, [
    "orgName",
    "deptName",
    "departmentName",
    "organizationName"
  ])

  const shiftName = deepPick(root, [
    "shiftName",
    "className",
    "workShiftName"
  ])

  const dateStr = deepPick(root, [
    "date",
    "workDate",
    "attendanceDate",
    "recordDate",
    "day",
    "statisticsDate"
  ]) || dateHint

  const clockInRaw = deepPick(root, [
    "clockInTime",
    "inTime",
    "onClockTime",
    "onTime",
    "startTime",
    "checkInTime",
    "signInTime"
  ])

  // 班次未打卡标志优先，避免把计划下班时间当成刷脸记录。
  const shift = (root.dailyDetail || root).shiftDetails?.[0]
  const offClocked = shift?.offClocked ?? root.offClocked
  const latestOutRaw = [false, 0, "0"].includes(offClocked) ? null : deepPick(root, [
    "clockOffTime",
    "clockOutTime",
    "outTime",
    "offTime",
    "latestOutTime",
    "lastOutTime",
    "checkOutTime",
    "signOutTime"
  ])

  const inStatusDesc = deepPick(root, [
    "inStatusDesc",
    "clockInStatusDesc",
    "onClockStatusDesc",
    "inStatus",
    "clockInStatusName",
    "signInStatusDesc"
  ]) || ""

  // 原始离场状态写入快照，今日界面仅展示已认定的下班状态。
  const outSwipeStatus = deepPick(root, [
    "outStatusDesc",
    "clockOffStatusDesc",
    "clockOutStatusDesc",
    "offStatusDesc",
    "outStatus",
    "clockOutStatusName",
    "signOutStatusDesc"
  ]) || ""

  const inTime = parseAnyDateTime(clockInRaw, dateStr)
  const outSwipeTime = parseAnyDateTime(latestOutRaw, dateStr)
  const today = String(dateStr).replace(/\//g, "-").slice(0, 10) === formatDateKey(now)
  const latestOutTime = resolveAttendanceCheckout(inTime, outSwipeTime, today, offClocked)
  const outStatusDesc = today && inTime && !latestOutTime ? "" : outSwipeStatus

  const hasClockIn = !!inTime
  const hasOutRecord = !!latestOutTime

  const targetMs = CONFIG.TARGET_HOURS * 60 * 60 * 1000
  const flexibleAttendance = calculateFlexibleAttendance(inTime, latestOutTime, targetMs)

  let currentWorkMs = 0
  let latestOutWorkMs = 0
  let targetTime = null

  // 没打下班卡时不累计工时。倒计时只算到应走时间，到点后剩余为 0。
  let remainingMs = 0

  if (hasClockIn) {
    targetTime = flexibleAttendance.expectedCheckoutTime

    if (hasOutRecord) {
      // 已打下班卡：实际离场时间必须达到动态应下班时间。
      latestOutWorkMs = Math.max(0, latestOutTime.getTime() - inTime.getTime())
      currentWorkMs = latestOutWorkMs
      remainingMs = Math.max(0, targetTime.getTime() - latestOutTime.getTime())
    } else if (targetTime && now.getTime() < targetTime.getTime()) {
      remainingMs = targetTime.getTime() - now.getTime()
    }
  }

  const targetReached = hasClockIn && !!targetTime && (
      hasOutRecord
          ? latestOutTime.getTime() >= targetTime.getTime()
          : now.getTime() >= targetTime.getTime()
  )

  const remainingMinutes = remainingMs > 0
      ? Math.ceil(remainingMs / 1000 / 60)
      : 0

  const countdownText = !hasClockIn
      ? "--"
      : remainingMs > 0
          ? formatCountdown(remainingMs)
          : hasOutRecord ? "考勤正常" : "未打下班卡"

  return {
    ok: true,

    raw,

    personName,
    orgName,
    shiftName,
    date: dateStr,

    hasClockIn,
    hasOutRecord,

    inTime,
    latestOutTime,
    outSwipeTime,
    outSwipeStatus,
    offClocked,

    inStatusDesc,
    outStatusDesc,

    lateMinutes: flexibleAttendance.lateMinutes,
    earlyMinutes: flexibleAttendance.earlyMinutes,
    workDeficitMinutes: flexibleAttendance.workDeficitMinutes,
    expectedCheckoutTime: flexibleAttendance.expectedCheckoutTime,

    currentWorkMs,
    latestOutWorkMs,

    targetTime,
    targetReached,
    remainingMinutes,
    countdownText
  }
}


// ==================== 功能 1：离开公司检查 ====================

function attendanceCheckResultText(data) {
    const review = todayNormalReview(); if (review) return normalReviewLabel(review)
    if (!data?.ok) return "检查失败：" + managementErrorText(data?.error || "未知错误")
    if (data.isRestDay) return "休息日"
    if (!data.hasClockIn) return "未检测到上班卡"
    const issue = attendanceStatusLabel(data)
    if (missingCheckout(data)) {
        return (confirmedMissedCheckout() ? "已确认漏卡 · 本机已记录" : "⚠ 未打下班卡，请立即打卡")
            + (issue ? " · " + issue : "")
    }
    if (data.hasOutRecord) {
        return issue || (data.targetReached ? "考勤正常 · 已打下班卡" : "已打下班卡 · 工时不足")
    }
    if (issue) return issue + " · 工作中"
    return "工作中 · 还差 " + formatRemainText(data.remainingMinutes)
}

// 离开公司时只对已经到点且尚未打卡的情况升级提醒。
function leaveCheckStatus(data) {
  if (todayNormalReview()) return "completed"
  if (!data?.ok) return confirmedMissedCheckout() ? "missed_confirmed" : "check_failed"
  if (data.isRestDay) return "rest_day"
  if (!data.hasClockIn) return "no_clock_in"
  if (missingCheckout(data)) return confirmedMissedCheckout() ? "missed_confirmed" : checkoutSnoozed() ? "snoozed" : "missing_checkout"
  if (data.hasOutRecord && data.targetReached) return "completed"
  return "before_target"
}
function checkoutSnoozeKey(day = formatDateKey(now)) {
  return "attendance-checkout-snooze:"+CONFIG.USERNAME+":"+day
}
function checkoutSnoozed() {
  return !!CONFIG.USERNAME && Number(readKeychainValue(checkoutSnoozeKey())||0)>Date.now()
}
function clearCheckoutSnooze() {
  const key=checkoutSnoozeKey()
  if(Keychain.contains(key)) Keychain.remove(key)
}
function phoneWarningRequestKey(day = formatDateKey(now)) {
  return "attendance-phone-warning:"+CONFIG.USERNAME+":"+day
}
function phoneWarningRequested() {
  return !!CONFIG.USERNAME && readKeychainValue(phoneWarningRequestKey())==="1"
}
function readCheckoutWarningResolution() {
  if(!CONFIG.USERNAME) return {ok:false,error:"请先配置账号"}
  if(todayNormalReview()) return {ok:true,decisionStatus:"completed"}
   if(confirmedMissedCheckout()) return {ok:true,decisionStatus:"missed_confirmed"}
  const data=loadCachedAttendanceSummary()
  if(data.ok && data.hasOutRecord && data.targetReached) return data
  return {ok:false,decisionStatus:"warning_keep",error:"尚未确认有效下班卡或漏卡，请在管理页处理"}
}
function requestPhoneWarningRelease() {
  // 只请求系统专注模式关闭；快捷指令必须在第一步处理此输入，
  // 不允许再次运行 Scriptable（管理页仍占用 WebView 运行环境）。
  if(checkoutShortcutOutput(readCheckoutWarningResolution(),"sync_warning").focusAction!=="off") return false
  Safari.open("shortcuts://run-shortcut?name="+encodeURIComponent(CONFIG.CHECK_SHORTCUT_NAME)+"&input=text&text=clear_warning")
  return true
}
function checkoutShortcutOutput(data, action) {
  const status=data?.decisionStatus || leaveCheckStatus(data)
  const resolved=status==="completed" || status==="missed_confirmed"
  const focusAction=resolved?"off":status==="missing_checkout" && ["leave","recheck","check"].includes(action)?"on":"keep"
  const message=status==="warning_keep"?"尚未确认有效下班卡或漏卡，保留警告":status==="snoozed"?"已暂停强提醒，5分钟后请重新检查":status==="missed_confirmed"?"已确认漏卡 · 本机已记录":attendanceCheckResultText(data)
  return {ok:!!data?.ok,status,message,focusAction,requiresAction:status==="missing_checkout",shouldLock:status==="missing_checkout" && action==="leave"}
}
function checkoutEscalationIds() {
  return [0,1,3,5,"snooze"].map(m => "attendance-helper-leave-alert-"+m)
}
async function handleCheckoutDecision(action) {
  if(todayNormalReview()) { await clearReviewedAttendanceWarnings(); return {ok:true,decisionStatus:"completed"} }
  if(!CONFIG.USERNAME) return {ok:false,error:"请先配置账号"}
  now=new Date()
  const day=formatDateKey(now)
  let data=await getAttendanceSummary()
  // 手动确认可使用当天已有快照，但绝不把网络故障当作打卡成功。
  if(!data.ok) {
    const cached=loadCachedAttendanceSummary()
    if(cached.ok && String(cached.date).split("/").join("-").slice(0,10)===day && missingCheckout(cached)) data=cached
  }
  if(formatDateKey(new Date())!==day) return {ok:false,error:"日期已变化，请重新操作"}
  if(data.ok && data.hasOutRecord && data.targetReached) { await cancelCheckoutEscalation(); clearCheckoutSnooze(); return data }
  if(confirmedMissedCheckout(day)) {
    await cancelCheckoutEscalation(); clearCheckoutSnooze()
    return {...data,ok:true,decisionStatus:"missed_confirmed"}
  }
  if(!missingCheckout(data)) return {ok:false,error:data.ok?"当前没有待确认的下班漏卡":data.error}
  if(action==="confirm_missed") {
    Keychain.set(missedCheckoutKey(day),"1")
    clearCheckoutSnooze()
    await cancelCheckoutEscalation()
    try {await Notification.removePending(["attendance-helper-checkout-due","attendance-helper-upcoming-work"])} catch (_) {}
    return {...data,decisionStatus:"missed_confirmed"}
  }
  const until=Date.now()+5*60000
  if(formatDateKey(new Date(until))!==day) return {ok:false,error:"已接近午夜，请手动确认今日漏卡"}
  await cancelCheckoutEscalation()
  const n=new Notification()
  n.identifier="attendance-helper-leave-alert-snooze"
  n.title="🚨 请重新确认下班卡"
  n.body="暂停提醒已结束，请检查打卡；无法返回时可确认漏卡。"
  n.sound="alert"
  n.openURL="scriptable:///run?scriptName=AttendanceHelper&mode=manage"
  n.setTriggerDate(new Date(until))
  await n.schedule()
  Keychain.set(checkoutSnoozeKey(day),String(until))
  return {...data,decisionStatus:"snoozed"}
}
async function cancelCheckoutEscalation() {
  try { await Notification.removePending(checkoutEscalationIds()) } catch (_) {}
  try { await Notification.removeDelivered(checkoutEscalationIds()) } catch (_) {}
}
async function scheduleCheckoutEscalation(data) {
  await cancelCheckoutEscalation()
  const start=Date.now()
  for (const minutes of [0,1,3,5]) {
    const at=new Date(start+minutes*60000)
    // 避免把当天的漏卡通知延续到第二天。
    if (formatDateKey(at)!==formatDateKey(now)) continue
    const n=new Notification()
    n.identifier="attendance-helper-leave-alert-"+minutes
    n.title=minutes===0 ? "🚨 请立即返回打下班卡！" : "🚨 下班卡仍需确认"
    n.body=minutes===0 ? "已到下班时间，未检测到有效下班卡。"+formatNotifyTimes(data) : "请检查最新打卡结果；如已打卡，请刷新考勤以停止提醒。"
    n.sound="alert"
    n.openURL="scriptable:///run?scriptName=AttendanceHelper&mode=manage"
    if(minutes) n.setTriggerDate(at)
    await n.schedule()
  }
}
async function handleLeaveCompany(existingData, escalate = true) {
  if(todayNormalReview()) { await clearReviewedAttendanceWarnings(); return {ok:true,decisionStatus:"completed"} }
  const data = existingData || await getAttendanceSummary()
  const state=leaveCheckStatus(data)
  if(state==="check_failed") {
    // 查询失败不等于漏卡：只发检查失败通知，不触发强提醒。
    await notify("打卡检查失败，请手动确认", data.error)
  } else if(state==="missing_checkout") {
    if(escalate) await scheduleCheckoutEscalation(data)
    else await notifyBrief("⚠ 未打下班卡！请立即打卡",formatNotifyTimes(data))
  } else if(state==="completed" || state==="missed_confirmed") {
    clearCheckoutSnooze()
    await cancelCheckoutEscalation()
  }
  // 未达到下班时间、无上班卡、已完成或已确认漏卡时静默返回。
  return data
}

// ==================== 功能 2：预约快满 9 小时提醒 ====================

/**
 * 读取本机的小组件主题和提前提醒设置。
 *
 * @return 经校验的考勤偏好设置
 * @author Kai
 * @date 2026/11/25 11:47
 */
function readAttendancePreferences() {
    const saved = readAttendanceRecord("attendance-helper-preferences-v1") || {}
    const styles = ["cyber", "fitness", "minimal", "heatmap"]
    return {
        theme: ["navy", "teal", "slate"].includes(saved.theme) ? saved.theme : "navy",
        remindMinutes: [0, 5, 15, 30, 45, 60].includes(saved.remindMinutes)
            ? saved.remindMinutes : CONFIG.NEAR_MINUTES,
        // 旧版偏好自动迁移：不同尺寸各有默认风格，用户可独立调整。
        widgetStyleSmall: styles.includes(saved.widgetStyleSmall) ? saved.widgetStyleSmall : "minimal",
        widgetStyleMedium: styles.includes(saved.widgetStyleMedium) ? saved.widgetStyleMedium : "fitness",
        widgetStyleLarge: styles.includes(saved.widgetStyleLarge) ? saved.widgetStyleLarge : "heatmap",
        transparentSmall: saved.transparentSmall === true,
        transparentMedium: saved.transparentMedium === true,
        transparentLarge: saved.transparentLarge === true
    }
}

/**
 * 读取考勤核查页与桌面状态格共用的主题颜色。
 *
 * @return 标题底色、强调色与日历浅底色
 * @author Kai
 * @date 2026/11/25 12:14
 */
function attendancePalette() {
    const palettes = {
        navy: { ink: "#213C62", accent: "#528AD9", paper: "#EEF4FC" },
        teal: { ink: "#184C49", accent: "#3A9D90", paper: "#E9F6F3" },
        slate: { ink: "#414450", accent: "#868A9F", paper: "#F0F0F5" }
    }
    return palettes[readAttendancePreferences().theme]
}

/**
 * 保存考勤配置，并在提醒时间变化时重排通知。
 *
 * @param next 更新后的本机偏好
 * @param previous 保存前的偏好
 * @author Kai
 * @date 2026/11/25 13:01
 */
async function saveAttendancePreferences(next, previous) {
    Keychain.set("attendance-helper-preferences-v1", JSON.stringify(next))
    if (next.remindMinutes === previous.remindMinutes) return

    // 清理同一业务日的预约，然后按新的提前量安排提醒。
    await Notification.removePending(["attendance-helper-upcoming-work"])
    const key = "schedule9-" + formatDateKey(now)
    if (Keychain.contains(key)) Keychain.remove(key)
    await handleScheduleNineHours()
}

/**
 * 为今日尚在工作的用户预约达到目标工时前的通知
 *
 * @author Kai
 * @date 2026/11/24 17:55
 */
async function handleScheduleNineHours(existingData) {
    if(todayNormalReview()) { await clearReviewedAttendanceWarnings(); return {ok:true,decisionStatus:"completed"} }
    now = new Date()
    const minutes = readAttendancePreferences().remindMinutes
    if (!(await isChinaWorkday(now))) return {ok:true,isRestDay:true}

  const data = existingData || await getAttendanceSummary()

  if (!data.ok) {
    await notify("工时提醒失败", data.error)
    return data
  }

  if (!data.hasClockIn) {
    await notifyBrief("未打卡", "今天还没有上班记录")
    return data
  }

  if (data.hasOutRecord) {
    await Notification.removePending(["attendance-helper-checkout-due"])
    return data
  }
  if (missingCheckout(data)) {
    await handleNearNineHours(data)
    return data
  }
  // 到点提醒独立于提前提醒开关；仅提示检查，不假定实时接口结果。
  const due = new Notification()
  due.identifier = "attendance-helper-checkout-due"
  due.title = "⚠ 下班时间到了，请确认下班卡"
  due.subtitle = "请立即打卡并刷新考勤确认，不要仅看工时。"
  due.sound = "default"
  due.setTriggerDate(data.targetTime)
  await due.schedule()
  if (!minutes) return data

  const remindTime = new Date(
      data.inTime.getTime() +
      (CONFIG.TARGET_HOURS * 60 - minutes) * 60 * 1000
  )

  const key = "schedule9-" + formatDateKey(now)

  if (Keychain.contains(key)) {
    return data
  }

  if (remindTime <= new Date()) {
    await notifyBrief(
        formatRemainTitle(data.remainingMinutes),
        formatNotifyTimes(data)
    )
  } else {
    const n = new Notification()
    n.identifier = "attendance-helper-upcoming-work"
    n.title = formatRemainTitle(minutes)
    n.subtitle = formatNotifyTimes(data)
    n.sound = "default"
    n.setTriggerDate(remindTime)
    await n.schedule()
  }

  Keychain.set(key, "1")
  return data
}


// ==================== 功能 3：定时检查是否快满 9 小时 ====================

/**
 * 在定时检查中补发提前通知或到点通知
 *
 * @author Kai
 * @date 2026/11/24 17:55
 */
async function handleNearNineHours(existingData) {
  if(todayNormalReview()) { await clearReviewedAttendanceWarnings(); return {ok:true,decisionStatus:"completed"} }
  now = new Date()
  if (!(await isChinaWorkday(now))) return {ok:true,isRestDay:true}
  const data = existingData || await getAttendanceSummary()

  if (!data.ok || !data.hasClockIn) return data

  if (data.targetReached || missingCheckout(data)) {
    if (missingCheckout(data) && (checkoutSnoozed() || confirmedMissedCheckout())) return data
    // Fresh-query completion is handled centrally by getAttendanceSummary.
    if (data.hasOutRecord) return data
    const key = "targetReached-" + CONFIG.USERNAME + ":" + formatDateKey(now) + (confirmedMissedCheckout() ? "-confirmed-missed" : "-missing")

    if (!Keychain.contains(key)) {
      await notifyBrief(
          confirmedMissedCheckout() ? "⚠ 已确认漏卡 · 已使用一次漏卡机会" : "⚠ 未打下班卡！请立即打卡",
          formatNotifyTimes(data)
      )

      Keychain.set(key, "1")
    }

    return data
  }

  // 已成功预约提前通知时，让 iOS 投递，避免定时检查重复提醒。
  if (
      !Keychain.contains("schedule9-" + formatDateKey(now)) &&
      !data.hasOutRecord &&
      data.remainingMinutes <= readAttendancePreferences().remindMinutes &&
      data.remainingMinutes > 0
  ) {
    const key = "near9-" + formatDateKey(now)

    if (!Keychain.contains(key)) {
      await notifyBrief(
          formatRemainTitle(data.remainingMinutes),
          formatNotifyTimes(data)
      )

      Keychain.set(key, "1")
    }
  }
  return data
}


// ==================== 小组件多风格渲染 ====================

function widgetStyleKey(family) {
    if (family === "small") return "widgetStyleSmall"
    if (family === "large" || family === "extraLarge") return "widgetStyleLarge"
    return "widgetStyleMedium"
}

function widgetStyleForFamily(family, override) {
    if (WIDGET_STYLE_IDS.includes(override)) return override
    const preferences = readAttendancePreferences()
    return preferences[widgetStyleKey(family)] || WIDGET_STYLE_DEFAULTS[family] || "fitness"
}



function adaptiveWidgetColor(light, dark, lightAlpha = 1, darkAlpha = 1) {
    const lightColor = new Color(light, lightAlpha)
    const darkColor = new Color(dark, darkAlpha)
    const value = typeof Color.dynamic === "function"
        ? Color.dynamic(lightColor, darkColor) : darkColor
    return { __attendanceDynamicColor: true, value, light, dark }
}

function widgetColor(value) {
    return value && value.__attendanceDynamicColor ? value.value : new Color(value)
}

function widgetStylePalette(style) {
    const palettes = {
        cyber: {
            background: "#071321", background2: "#102B42", text: "#F2FAFF",
            muted: "#91AFC3", accent: "#54E6DC", accent2: "#A8FF75",
            track: "#203B50", cell: "#10283B", good: "#39C7A2",
            warning: "#E6AD54", abnormal: "#D96A69", neutral: "#344C60"
        },
        fitness: {
            background: "#0C1017", background2: "#151E29", text: "#F5F7FA",
            muted: "#98A5B4", accent: "#B9F36A", accent2: "#63B9FF",
            track: "#2B3540", cell: "#18222D", good: "#65D5A6",
            warning: "#F2B75E", abnormal: "#F17B72", neutral: "#354252"
        },
        minimal: {
            background: "#F2F2EC", background2: "#E7E8E0", text: "#171A18",
            muted: "#777D77", accent: "#222824", accent2: "#5C665E",
            track: "#D7D9D0", cell: "#E5E7DF", good: "#AFC7B6",
            warning: "#E7D4AC", abnormal: "#D9B6B0", neutral: "#D6D9D1"
        },
        heatmap: {
            background: "#0C1724", background2: "#15283A", text: "#F3F7FB",
            muted: "#92A7BA", accent: "#53D6D0", accent2: "#A7F0A1",
            track: "#263A4C", cell: "#172A3B", good: "#26715E",
            warning: "#A16530", abnormal: "#A84747", neutral: "#344A60"
        }
    }
    const base = palettes[style] || palettes.fitness
    if (!WIDGET_RENDER_STATE.transparent) return base

    // Transparent variants retain each theme's identity while adapting text to light/dark appearance.
    const variants = {
        cyber: {
            text: ["#102A43", "#F2FAFF"], muted: ["#526B80", "#B6C8D8"],
            accent: ["#007E87", "#54E6DC"], accent2: ["#4D7C0F", "#A8FF75"],
            good: ["#146C49", "#65D5A6"], warning: ["#925900", "#F2B75E"],
            abnormal: ["#B42318", "#FF8176"], neutral: ["#64748B", "#9EAFBF"],
            canvasAccent: "#54E6DC", canvasAccent2: "#A8FF75"
        },
        fitness: {
            text: ["#172033", "#F5F7FA"], muted: ["#536273", "#B7C4D2"],
            accent: ["#4D7C0F", "#B9F36A"], accent2: ["#1D4ED8", "#63B9FF"],
            good: ["#16734D", "#65D5A6"], warning: ["#925900", "#F2B75E"],
            abnormal: ["#B42318", "#F17B72"], neutral: ["#64748B", "#A4B3C2"],
            canvasAccent: "#B9F36A", canvasAccent2: "#63B9FF"
        },
        minimal: {
            text: ["#171A18", "#F4F5F1"], muted: ["#5F675F", "#B9C0B8"],
            accent: ["#303B33", "#E2E8E0"], accent2: ["#536257", "#C4D0C5"],
            good: ["#166534", "#86EFAC"], warning: ["#92400E", "#FCD34D"],
            abnormal: ["#B42318", "#FF8A80"], neutral: ["#647067", "#A8B0A8"],
            canvasAccent: "#536257", canvasAccent2: "#9AA99C"
        },
        heatmap: {
            text: ["#132B3B", "#F3F7FB"], muted: ["#536C7D", "#AFC1D0"],
            accent: ["#0F766E", "#53D6D0"], accent2: ["#4D7C0F", "#A7F0A1"],
            good: ["#146C49", "#69D9AA"], warning: ["#925900", "#F2B75E"],
            abnormal: ["#B42318", "#FF8176"], neutral: ["#64788A", "#9DB0C1"],
            canvasAccent: "#53D6D0", canvasAccent2: "#A7F0A1"
        }
    }
    const v = variants[style] || variants.fitness
    const adaptive = pair => adaptiveWidgetColor(pair[0], pair[1])
    return {
        ...base,
        text: adaptive(v.text),
        muted: adaptive(v.muted),
        accent: adaptive(v.accent),
        accent2: adaptive(v.accent2),
        good: adaptive(v.good),
        warning: adaptive(v.warning),
        abnormal: adaptive(v.abnormal),
        neutral: adaptive(v.neutral),
        track: adaptiveWidgetColor("#64748B", "#CBD5E1", 0.28, 0.32),
        cell: adaptiveWidgetColor("#FFFFFF", "#0B1726", 0.66, 0.64),
        background2: adaptiveWidgetColor("#FFFFFF", "#0B1726", 0.78, 0.76),
        goodFill: adaptiveWidgetColor("#16A34A", "#34D399", 0.18, 0.24),
        warningFill: adaptiveWidgetColor("#D97706", "#FBBF24", 0.18, 0.24),
        abnormalFill: adaptiveWidgetColor("#DC2626", "#F87171", 0.18, 0.26),
        neutralFill: adaptiveWidgetColor("#64748B", "#94A3B8", 0.12, 0.22),
        accentFill: adaptiveWidgetColor(v.accent[0], v.accent[1], 0.16, 0.22),
        alertFill: adaptiveWidgetColor("#DC2626", "#F87171", 0.2, 0.28),
        canvasAccent: v.canvasAccent,
        canvasAccent2: v.canvasAccent2
    }
}

function widgetTransparentKey(family) {
    if (family === "small") return "transparentSmall"
    if (family === "medium") return "transparentMedium"
    if (["large", "extraLarge", "extraLargePortrait"].includes(family)) return "transparentLarge"
    return null
}

function supportsTransparentWidgetBackground(widget) {
    const version = String(Device.systemVersion()).split(".").map(Number)
    return (version[0] > 27 || (version[0] === 27 && version[1] >= 2)) &&
        "backgroundStyle" in widget
}

function applyWidgetStyleBackground(widget, style, family, previewTransparent) {
    WIDGET_RENDER_STATE.transparent = false
    const p = widgetStylePalette(style)
    if (style === "cyber" || style === "heatmap") {
        const gradient = new LinearGradient()
        gradient.startPoint = new Point(0, 0)
        gradient.endPoint = new Point(1, 1)
        gradient.locations = [0, 1]
        gradient.colors = [widgetColor(p.background2), widgetColor(p.background)]
        widget.backgroundGradient = gradient
    } else {
        widget.backgroundColor = widgetColor(p.background)
    }
    const key = widgetTransparentKey(family)
    const enabled = key && (typeof previewTransparent === "boolean"
        ? previewTransparent : readAttendancePreferences()[key])
    // Keep the original theme as a fallback; native style replaces it on supported systems.
    if (enabled && supportsTransparentWidgetBackground(widget)) {
        try {
            widget.backgroundStyle = "transparent"
            WIDGET_RENDER_STATE.transparent = true
            return true
        } catch (_) {
            // Native support may be missing even on a compatible OS.
        }
    }
    return false
}

// Pure display calculation; elapsed time is provisional until a valid checkout is confirmed.
function getAttendanceProgress(data, timestamp = Date.now()) {
    const start = data?.inTime?.getTime?.()
    const requiredDefault = CONFIG.TARGET_HOURS * 3600000
    if (!data?.ok || !data.hasClockIn || !Number.isFinite(start)) {
        return { elapsedMs: 0, requiredMs: requiredDefault, remainingMs: requiredDefault, ratio: 0, reached: false }
    }
    const target = data.targetTime?.getTime?.()
    const requiredMs = Number.isFinite(target) && target > start ? target - start : requiredDefault
    const checkout = data.latestOutTime?.getTime?.()
    const end = data.hasOutRecord && Number.isFinite(checkout) ? checkout : timestamp
    const elapsedMs = Math.max(0, end - start)
    return { elapsedMs, requiredMs, remainingMs: Math.max(0, requiredMs - elapsedMs),
        ratio: Math.max(0, Math.min(1, elapsedMs / Math.max(1, requiredMs))),
        reached: elapsedMs >= requiredMs }
}

function widgetRenderTimestamp() {
    return Number.isFinite(WIDGET_RENDER_STATE.at) ? WIDGET_RENDER_STATE.at : Date.now()
}

function widgetWorkProgress(data) {
    return getAttendanceProgress(data, widgetRenderTimestamp()).ratio
}

function widgetElapsedText(data) {
    if (!data || !data.ok) return "需更新"
    if (!data.hasClockIn || !data.inTime) return "未打卡"
    return formatShortDuration(getAttendanceProgress(data, widgetRenderTimestamp()).elapsedMs)
}

// Native WidgetDate timers keep moving while Scriptable is not running.
// The midnight anchor is the device-local clock; a past clock-in date counts elapsed work time.
function widgetStartOfDay(timestamp = widgetRenderTimestamp()) {
    const start = new Date(timestamp)
    start.setHours(0, 0, 0, 0)
    return start
}

function addNativeTimer(parent, date, font, color) {
    if (!date || typeof date.getTime !== "function" || !Number.isFinite(date.getTime())) {
        const fallback = parent.addText("—")
        fallback.font = font
        fallback.textColor = widgetColor(color || "#FFFFFF")
        fallback.lineLimit = 1
        fallback.minimumScaleFactor = 0.55
        return fallback
    }
    const timer = parent.addDate(date)
    timer.applyTimerStyle()
    timer.font = font
    timer.textColor = widgetColor(color || "#FFFFFF")
    timer.lineLimit = 1
    timer.minimumScaleFactor = 0.55
    return timer
}

function addNativeClock(parent, font, color) {
    return addNativeTimer(parent, widgetStartOfDay(), font, color)
}

function addLiveElapsedTimer(parent, data, font, color) {
    if (!data || !data.ok || !data.hasClockIn || !data.inTime) {
        const fallback = parent.addText(data && data.ok ? "未打卡" : "需更新")
        fallback.font = font
        fallback.textColor = widgetColor(color || "#FFFFFF")
        fallback.lineLimit = 1
        fallback.minimumScaleFactor = 0.55
        return fallback
    }
    if (data.hasOutRecord) {
        const completed = parent.addText(widgetElapsedText(data))
        completed.font = font
        completed.textColor = widgetColor(color || "#FFFFFF")
        completed.lineLimit = 1
        completed.minimumScaleFactor = 0.55
        return completed
    }
    return addNativeTimer(parent, data.inTime, font, color)
}

function addAttendanceElapsedLine(parent, data, labelText, fontSize, color) {
    const row = parent.addStack()
    row.layoutHorizontally()
    row.centerAlignContent()
    const issue = attendanceStatusLabel(data)
    const warning = missingCheckout(data) ? checkoutWarningTitle(data) + "！" : ""
    const displayLabel = warning ? warning + (issue ? " · " + issue : "") : issue ? issue + " · " + labelText : labelText
    const label = row.addText(displayLabel)
    label.font = Font.mediumSystemFont(fontSize)
    label.textColor = widgetColor(color)
    label.lineLimit = 1
    label.minimumScaleFactor = 0.65
    row.addSpacer(4)
    const timer = addLiveElapsedTimer(row, data, Font.mediumSystemFont(fontSize), color)
    timer.minimumScaleFactor = 0.5
    return row
}

function missedCheckoutKey(day) { return "attendance-missed-checkout:" + CONFIG.USERNAME + ":" + day }
function confirmedMissedCheckout(day = formatDateKey(now)) { return !!CONFIG.USERNAME && readKeychainValue(missedCheckoutKey(day)) === "1" }
function checkoutWarningTitle(data) { return confirmedMissedCheckout() && missingCheckout(data) ? "已确认漏卡" : "未打下班卡" }
function missingCheckout(data) {
    if(todayNormalReview()) return false
    return !!(data && data.ok && data.hasClockIn && !data.hasOutRecord && (data.targetReached || (data.targetTime && Date.now() >= data.targetTime.getTime())))
}

function widgetStatusText(data) {
    if (data && data.isRestDay) return "休息日"
    if (!data || !data.ok) return data && data.cacheMiss ? "需要更新" : "数据暂不可用"
    if (!data.hasClockIn) return "等待上班卡"
    const issue = attendanceStatusLabel(data)
    if (missingCheckout(data)) return checkoutWarningTitle(data) + "！" + (issue ? " · " + issue : "")
    if (issue) return issue
    if (data.targetReached && data.hasOutRecord) return "✓ 今日考勤完成"
    return "距离达标还差 " + formatRemainText(data.remainingMinutes || 0)
}

function addStyledHeader(widget, label, p) {
    const row = widget.addStack()
    row.layoutHorizontally()
    row.centerAlignContent()
    const title = row.addText(label)
    title.font = Font.boldSystemFont(10)
    title.textColor = widgetColor(p.muted)
    title.lineLimit = 1
    row.addSpacer()
    // Keep the existing timestamp footprint; on 1.8 it doubles as a native refresh action.
    const refresh = row.addStack()
    refresh.centerAlignContent()
    const interactive = supportsNativeWidgetAction(refresh)
    if (interactive) {
        const icon = refresh.addText("↻")
        icon.font = Font.mediumSystemFont(9)
        icon.textColor = widgetColor(p.accent)
        icon.lineLimit = 1
        refresh.addSpacer(2)
    }
    addNativeClock(refresh, Font.mediumSystemFont(9), interactive ? p.accent : p.muted)
    if (interactive) refresh.setAction("刷新考勤", { id: "attendance-refresh" })
    else refresh.url = getWidgetUrl()
}

function supportsNativeWidgetAction(stack) {
    return typeof stack.setAction === "function" &&
        Number.parseInt(Device.systemVersion(), 10) >= 17
}

// Scriptable 1.8 takes progress in percent, whereas our calculation uses a 0–1 ratio.
// Older versions retain the existing custom track and all theme colors.
function addNativeLinearProgress(parent, width, progress, color, trackColor, height) {
    if (typeof parent.addProgress !== "function") return false
    const ratio = Number.isFinite(progress) ? Math.max(0, Math.min(1, progress)) : 0
    const bar = parent.addProgress(ratio * 100, {
        style: "linear",
        progressColor: widgetColor(color),
        trackColor: widgetColor(trackColor),
        thickness: height
    })
    bar.size = new Size(width, height)
    return true
}

function addStyledProgress(parent, data, width, p, height = 5) {
    const progress = data && data.ok ? widgetWorkProgress(data) : 0
    if (addNativeLinearProgress(parent, width, progress, missingCheckout(data) ? "#EF4444" : p.accent, p.track, height)) return
    const track = parent.addStack()
    track.layoutHorizontally()
    track.backgroundColor = widgetColor(p.track)
    track.cornerRadius = Math.ceil(height / 2)
    track.size = new Size(width, height)
    const fillWidth = Math.max(0, Math.min(width, Math.round(width * progress)))
    if (fillWidth > 0) {
        const fill = track.addStack()
        fill.backgroundColor = widgetColor(missingCheckout(data) ? "#EF4444" : p.accent)
        fill.cornerRadius = Math.ceil(height / 2)
        fill.size = new Size(fillWidth, height)
    }
    if (fillWidth < width) track.addSpacer(width - fillWidth)
}

function addStyledInfoRow(parent, items, width, p, height = 42) {
    const row = parent.addStack()
    row.layoutHorizontally()
    row.spacing = 6
    const cellWidth = Math.floor((width - 12) / 3)
    items.forEach((item, index) => {
        const cell = row.addStack()
        cell.layoutVertically()
        cell.backgroundColor = widgetColor(p.cell)
        cell.cornerRadius = 8
        cell.setPadding(5, 7, 5, 7)
        cell.size = new Size(index === 2 ? width - 12 - cellWidth * 2 : cellWidth, height)
        const label = cell.addText(item[0])
        label.font = Font.systemFont(9)
        label.textColor = widgetColor(p.muted)
        label.lineLimit = 1
        cell.addSpacer(2)
        const value = cell.addText(item[1])
        value.font = Font.boldSystemFont(13)
        value.textColor = widgetColor(p.text)
        value.lineLimit = 1
        value.minimumScaleFactor = 0.65
    })
}

function fitnessPunchProgress(data) {
    if (!data || !data.ok) return 0
    if (data.hasOutRecord) return 1
    return data.hasClockIn ? 0.5 : 0
}

function createFitnessRingsImage(data, size, workProgressOverride, punchProgressOverride) {
    const context = new DrawContext()
    context.size = new Size(size, size)
    context.opaque = false
    context.respectScreenScale = true
    const palette = widgetStylePalette("fitness")
    const workProgress = Number.isFinite(workProgressOverride)
        ? Math.max(0, Math.min(1, workProgressOverride))
        : widgetWorkProgress(data)
    const punchProgress = Number.isFinite(punchProgressOverride)
        ? Math.max(0, Math.min(1, punchProgressOverride))
        : fitnessPunchProgress(data)
    // 外环：工时目标完成度；内环：上下班两次打卡的完成度（各占 50%）。
    const specs = [
        { inset: 4, width: 7, progress: workProgress, color: missingCheckout(data) && !Number.isFinite(workProgressOverride) ? "#EF4444" : (WIDGET_RENDER_STATE.transparent ? palette.canvasAccent : palette.accent) },
        { inset: 17, width: 6, progress: punchProgress, color: missingCheckout(data) && !Number.isFinite(punchProgressOverride) ? "#EF4444" : (WIDGET_RENDER_STATE.transparent ? palette.canvasAccent2 : palette.accent2) }
    ]
    for (const spec of specs) {
        const rect = new Rect(spec.inset, spec.inset, size - spec.inset * 2, size - spec.inset * 2)
        context.setStrokeColor(new Color(WIDGET_RENDER_STATE.transparent ? "#7B8794" : "#2B3540", WIDGET_RENDER_STATE.transparent ? 0.48 : 1))
        context.setLineWidth(spec.width)
        context.strokeEllipse(rect)
        if (spec.progress <= 0) continue
        const cx = size / 2, cy = size / 2
        const radius = (size - spec.inset * 2) / 2
        const start = -Math.PI / 2
        const end = start + Math.PI * 2 * spec.progress
        const steps = Math.max(2, Math.ceil(72 * spec.progress))
        const path = new Path()
        for (let i = 0; i <= steps; i++) {
            const angle = start + (end - start) * i / steps
            const point = new Point(cx + Math.cos(angle) * radius, cy + Math.sin(angle) * radius)
            if (i === 0) path.move(point)
            else path.addLine(point)
        }
        context.addPath(path)
        context.setStrokeColor(widgetColor(spec.color))
        context.setLineWidth(spec.width)
        context.strokePath()
    }
    return context.getImage()
}

function addFitnessRing(parent, data, size, workProgressOverride, punchProgressOverride) {
    const image = parent.addImage(createFitnessRingsImage(data, size, workProgressOverride, punchProgressOverride))
    image.imageSize = new Size(size, size)
    image.resizable = false
    image.centerAlignImage()
}

function addFitnessMetricLine(parent, labelText, valueText, width, color, fontSize = 9, elapsedData = null, suffix = "") {
    const p = widgetStylePalette("fitness")
    const row = parent.addStack()
    row.layoutHorizontally()
    row.centerAlignContent()
    row.size = new Size(width, fontSize + 5)
    const dot = row.addStack()
    dot.backgroundColor = widgetColor(color)
    dot.cornerRadius = 3
    dot.size = new Size(6, 6)
    row.addSpacer(4)
    const label = row.addText(labelText)
    label.font = Font.mediumSystemFont(fontSize)
    label.textColor = widgetColor(p.muted)
    label.lineLimit = 1
    row.addSpacer()
    if (elapsedData && elapsedData.hasClockIn) {
        const value = addLiveElapsedTimer(row, elapsedData, Font.mediumSystemFont(fontSize), p.text)
        value.minimumScaleFactor = 0.45
        if (suffix) {
            const tail = row.addText(suffix)
            tail.font = Font.mediumSystemFont(fontSize)
            tail.textColor = widgetColor(p.text)
            tail.lineLimit = 1
        }
    } else {
        const value = row.addText(valueText)
        value.font = Font.mediumSystemFont(fontSize)
        value.textColor = widgetColor(p.text)
        value.lineLimit = 1
        value.minimumScaleFactor = 0.55
    }
}

function addFitnessProgressTrack(parent, width, progress, color, height = 4) {
    const p = widgetStylePalette("fitness")
    if (addNativeLinearProgress(parent, width, progress, color, p.track, height)) return
    const track = parent.addStack()
    track.layoutHorizontally()
    track.backgroundColor = widgetColor(p.track)
    track.cornerRadius = Math.ceil(height / 2)
    track.size = new Size(width, height)
    const fillWidth = Math.max(0, Math.min(width, Math.round(width * progress)))
    if (fillWidth > 0) {
        const fill = track.addStack()
        fill.backgroundColor = widgetColor(color)
        fill.cornerRadius = Math.ceil(height / 2)
        fill.size = new Size(fillWidth, height)
    }
    if (fillWidth < width) track.addSpacer(width - fillWidth)
}


function getWidgetMonthModel(data, currentOnly = false) {
    const todayKey = formatDateKey(now)
    const current = attendanceMonth()
    const savedMonth = attendanceMonth(readKeychainValue("attendance-widget-month:" + CONFIG.USERNAME))
    const month = currentOnly || savedMonth > current ? current : savedMonth
    const year = month.getFullYear()
    const monthKey = formatDateKey(month).slice(0, 7)
    const holidays = { [year]: readAttendanceRecord("attendance-history-calendar-" + year)?.holidays }
    const checked = data && data.ok ? new Map([[todayKey, data]]) : new Map()
    const weeks = attendanceMonthWeeks(month).map(week => week.map(date => {
        if (!date) return null
        const key = formatDateKey(date)
        return key <= todayKey
            ? buildAttendanceHistoryDay(date, holidays, checked)
            : { key, workday: false, state: "future", workedMs: null, requiredMs: CONFIG.TARGET_HOURS * 3600000 }
    }))
    const days = weeks.flat().filter(Boolean)
    const workdays = days.filter(day => day.workday)
    const settled = workdays.filter(day => Number.isFinite(day.workedMs))
    const averageClock = field => {
        const values = workdays
            .map(day => day[field])
            .filter(value => value && Number.isFinite(value.getTime()))
            .map(value => value.getHours() * 60 + value.getMinutes())
        if (!values.length) return "—"
        const minutes = Math.round(values.reduce((sum, value) => sum + value, 0) / values.length) % 1440
        return String(Math.floor(minutes / 60)).padStart(2, "0") + ":" + String(minutes % 60).padStart(2, "0")
    }
    return {
        month, monthKey, weeks, days, workdays,
        normal: workdays.filter(day => day.state === "normal").length,
        warnings: workdays.filter(isWidgetPendingWarning).length,
        abnormal: workdays.filter(isWidgetReviewedAbnormal).length,
        pending: workdays.filter(day => day.state === "neutral").length,
        active: workdays.filter(day => day.state === "active").length,
        average: settled.length
            ? formatShortDuration(settled.reduce((sum, day) => sum + day.workedMs, 0) / settled.length)
            : "—",
        averageIn: averageClock("clockInAt"),
        averageOut: averageClock("clockOutAt")
    }
}
function largeWidgetScale() {
    return Math.max(0.9, Math.min(1.12, homeScreenWidgetWidth("large") / 364))
}

function renderLargeMonthStats(widget, model, width, p, height = 38) {
    const row = widget.addStack()
    row.layoutHorizontally()
    row.spacing = 6
    row.size = new Size(width, height)
    const items = [
        ["本月达标", model.normal + " 天", p.good],
        ["待核查", model.warnings + " 天", p.warning],
        ["平均工时", model.average, p.accent]
    ]
    const cellWidth = Math.floor((width - 12) / 3)
    items.forEach((item, index) => {
        const cell = row.addStack()
        cell.layoutVertically()
        cell.centerAlignContent()
        cell.backgroundColor = widgetColor(p.cell)
        cell.cornerRadius = 8
        cell.setPadding(5, 6, 5, 6)
        cell.size = new Size(index === 2 ? width - 12 - cellWidth * 2 : cellWidth, height)
        const label = cell.addText(item[0])
        label.font = Font.systemFont(8)
        label.textColor = widgetColor(p.muted)
        label.lineLimit = 1
        const value = cell.addText(item[1])
        value.font = Font.boldSystemFont(11)
        value.textColor = widgetColor(item[2])
        value.lineLimit = 1
        value.minimumScaleFactor = 0.65
    })
}

function renderLargeWeekSummary(widget, model, width, p, rowHeight = 17, weekCount = 6) {
    addWidgetSectionTitle(widget, "每周达标情况", p)
    const weeks = model.weeks.slice(-weekCount)
    for (let index = 0; index < weeks.length; index++) {
        const days = weeks[index].filter(day => day && day.workday)
        if (!days.length) continue
        const done = days.filter(day => day.state === "normal").length
        const row = widget.addStack()
        row.layoutHorizontally()
        row.centerAlignContent()
        row.size = new Size(width, rowHeight)
        const label = row.addText(days[0].key.slice(-2) + "—" + days[days.length - 1].key.slice(-2) + "日")
        label.font = Font.systemFont(8)
        label.textColor = widgetColor(p.muted)
        label.size = new Size(48, rowHeight)
        const barWidth = Math.max(60, width - 112)
        const track = row.addStack()
        track.layoutHorizontally()
        track.centerAlignContent()
        track.backgroundColor = widgetColor(p.track)
        track.cornerRadius = 4
        track.size = new Size(barWidth, 5)
        const ratio = done / days.length
        if (ratio > 0) {
            const fill = track.addStack()
            fill.backgroundColor = widgetColor(p.good)
            fill.cornerRadius = 4
            fill.size = new Size(Math.max(2, Math.round(barWidth * ratio)), 5)
        }
        row.addSpacer(5)
        const count = row.addText(done + "/" + days.length)
        count.font = Font.boldSystemFont(8)
        count.textColor = widgetColor(p.text)
        count.size = new Size(42, rowHeight)
    }
}function renderLargeRecentLogs(widget, model, width, p, count = 4, rowHeight = 20) {
    addWidgetSectionTitle(widget, "最近打卡记录", p)
    const records = model.workdays
        .filter(day => day.clockInAt || Number.isFinite(day.workedMs))
        .slice(-count)
        .reverse()
    if (!records.length) {
        const empty = widget.addText("本月暂无可展示的打卡记录")
        empty.font = Font.systemFont(9)
        empty.textColor = widgetColor(p.muted)
        return
    }
    const weekdays = ["一", "二", "三", "四", "五", "六", "日"]
    for (const day of records) {
        const row = widget.addStack()
        row.layoutHorizontally()
        row.centerAlignContent()
        row.size = new Size(width, rowHeight)
        const dateCol = row.addStack()
        dateCol.layoutHorizontally()
        dateCol.centerAlignContent()
        dateCol.size = new Size(Math.floor(width * 0.26), rowHeight)
        const date = dateCol.addText(day.key.slice(5).replace("-", "/") + " 周" + (weekdays[day.weekday] || ""))
        date.font = Font.systemFont(rowHeight >= 20 ? 10 : 8)
        date.textColor = widgetColor(p.muted)
        date.lineLimit = 1
        dateCol.addSpacer(null)
        row.addSpacer(null)
        const times = row.addText(day.clockIn + "  —  " + day.clockOut)
        times.font = Font.mediumSystemFont(rowHeight >= 20 ? 10 : 8)
        times.textColor = widgetColor(p.text)
        times.lineLimit = 1
        times.minimumScaleFactor = 0.62
        row.addSpacer(null)
        const status = widgetDayStatusLabel(day)
        const statusCol = row.addStack()
        statusCol.layoutHorizontally()
        statusCol.centerAlignContent()
        statusCol.size = new Size(Math.floor(width * 0.19), rowHeight)
        statusCol.addSpacer(null)
        const badge = statusCol.addText(status)
        badge.font = Font.boldSystemFont(rowHeight >= 20 ? 10 : 8)
        badge.textColor = widgetColor(widgetDayStatusColor(day, p, p.accent))
        badge.lineLimit = 1
        badge.minimumScaleFactor = 0.75
    }
}

function addWidgetSectionTitle(widget, title, p) {
    const label = widget.addText(title)
    label.font = Font.boldSystemFont(9)
    label.textColor = widgetColor(p.muted)
    label.lineLimit = 1
}


function addWidgetMonthNavigation(widget, model, width, p, label) {
    const header = widget.addStack()
    header.layoutHorizontally()
    header.centerAlignContent()
    header.size = new Size(width, 22)
    const current = attendanceMonth()

    function addArrow(offset) {
        const button = header.addStack()
        button.centerAlignContent()
        button.size = new Size(22, 22)
        const target = new Date(model.month.getFullYear(), model.month.getMonth() + offset, 1)
        if (target.getFullYear() < 2000 || target > current) return
        const key = formatDateKey(target).slice(0, 7)
        const symbol = button.addText(offset < 0 ? "‹" : "›")
        symbol.font = Font.boldSystemFont(18)
        symbol.textColor = widgetColor(p.accent)
        if (typeof button.setAction === "function" && Number.parseInt(Device.systemVersion(), 10) >= 17) {
            button.setAction(offset < 0 ? "上个月" : "下个月", { id: "attendance-month:" + key })
        } else {
            button.url = getWeeklyAttendanceUrl(key)
        }
    }

    addArrow(-1)
    const center = header.addStack()
    center.layoutHorizontally()
    center.centerAlignContent()
    center.size = new Size(Math.max(90, width - 44), 22)
    const title = center.addText(model.monthKey.replace("-", " / "))
    title.font = Font.boldSystemFont(11)
    title.textColor = widgetColor(p.text)
    title.lineLimit = 1
    title.url = getWeeklyAttendanceUrl(model.monthKey)
    center.addSpacer()
    const meta = center.addText(label || (model.normal + "/" + model.workdays.length + " OK"))
    meta.font = Font.mediumSystemFont(8)
    meta.textColor = widgetColor(p.muted)
    meta.lineLimit = 1
    addArrow(1)
}

function isWidgetReviewedAbnormal(day) {
    return !!(day && (day.missedConfirmed || day.review?.decision === "abnormal"))
}

function isWidgetPendingWarning(day) {
    return !!(day && day.state === "warning" && !isWidgetReviewedAbnormal(day))
}

function widgetDayStatusLabel(day) {
    if (!day || !day.workday) return "休息"
    if (day.review?.decision === "team") return "团建 · 正常"
    if (day.missedConfirmed) return "已确认漏卡"
    if (day.review?.decision === "abnormal") return "已确认异常"
    if (day.review?.confirmed || day.review?.decision === "normal") return "已核实正常"
    if (day.state === "normal") return day.leaveHours > 0 ? "请假达标" : "达标"
    if (day.state === "warning") return day.review?.decision === "auto" && day.leaveHours > 0 ? "请假后仍差" : "待核查"
    if (day.state === "active") return "进行中"
    return "待查"
}

function widgetDayMarker(day) {
    if (!day || !day.workday) return "—"
    if (isWidgetReviewedAbnormal(day)) return "×"
    if (day.review?.confirmed || day.review?.decision === "normal" || day.state === "normal") return "✓"
    if (day.state === "warning") return "!"
    if (day.state === "active") return "●"
    return "·"
}

function widgetDayStatusColor(day, p, activeColor) {
    if (!day) return p.neutral
    if (isWidgetReviewedAbnormal(day)) return p.abnormal || "#C83D3D"
    if (day.checkoutMissing) return "#EF4444"
    if (day.state === "normal") return p.good
    if (day.state === "warning") return p.warning
    if (day.state === "active" || day.key === formatDateKey(now)) return activeColor || p.accent
    return p.neutral
}

function widgetDayFillColor(day, p, activeColor) {
    if (!day) return p.neutralFill || p.neutral
    if (isWidgetReviewedAbnormal(day)) return p.abnormalFill || p.abnormal
    if (day.checkoutMissing) return p.alertFill || "#EF4444"
    if (day.state === "normal") return p.goodFill || p.good
    if (day.state === "warning") return p.warningFill || p.warning
    if (day.state === "active" || day.key === formatDateKey(now)) return p.accentFill || activeColor || p.accent
    return p.neutralFill || p.neutral
}

function widgetDayProgress(day, data, at = widgetRenderTimestamp()) {
    if (!day || !day.workday) return 0
    const required = Number.isFinite(day.requiredMs) && day.requiredMs >= 0 ? day.requiredMs : CONFIG.TARGET_HOURS * 3600000
    const ratio = elapsed => Math.max(0, Math.min(1, elapsed / Math.max(1, required)))
    if (Number.isFinite(day.workedMs)) return required === 0 ? 1 : ratio(day.workedMs)
    if (day.key === formatDateKey(now)) {
        // 工时进度独立于考勤判定。到点未打下班卡时不能从 100% 掉回 0%。
        const start = day.clockInAt instanceof Date ? day.clockInAt.getTime() : NaN
        if (Number.isFinite(start)) return required === 0 ? 1 : ratio(at - start)
        return day.state === "normal" ? 1 : 0
    }
    // 历史缺失下班卡不能虚构实际工时。
    return day.state === "normal" ? 1 : 0
}

// 周柱图使用实际工时，独立于请假后的完成率和考勤判定。
function widgetWorkBarProgress(day, at = widgetRenderTimestamp()) {
    if (!day || !day.workday) return 0
    let elapsed = day.workedMs
    if (!Number.isFinite(elapsed)) {
        if (day.key !== formatDateKey(now) || !(day.clockInAt instanceof Date)) return 0
        elapsed = at - day.clockInAt.getTime()
    }
    if (!Number.isFinite(elapsed) || elapsed <= 0) return 0

    // 短工时保留底部空间，目标前一小时加大斜率，超时部分逐渐压缩。
    const hours = elapsed / 3600000
    const target = CONFIG.TARGET_HOURS
    const knee = Math.max(target / 2, target - 1)
    if (hours <= knee) return 0.36 * Math.sqrt(hours / knee)
    if (hours <= target) return 0.36 + 0.29 * (hours - knee) / (target - knee)
    const extra = hours - target
    return 0.65 + 0.35 * extra / (extra + 1)
}

function widgetDayBarColor(day, p, activeColor) {
    return widgetDayStatusColor(day, p, activeColor)
}

function addCyberTimelineEvent(parent, index, label, value, color, p) {
    const row = parent.addStack()
    row.layoutHorizontally()
    row.centerAlignContent()
    const dot = row.addStack()
    dot.backgroundColor = widgetColor(color)
    dot.cornerRadius = 3
    dot.size = new Size(6, 6)
    row.addSpacer(6)
    const title = row.addText(index + " / " + label)
    title.font = Font.mediumSystemFont(9)
    title.textColor = widgetColor(p.muted)
    title.lineLimit = 1
    row.addSpacer()
    const detail = row.addText(value)
    detail.font = Font.boldSystemFont(11)
    detail.textColor = widgetColor(p.text)
    detail.lineLimit = 1
    detail.minimumScaleFactor = 0.65
}

function renderCyberWeekStrip(widget, data, width, p) {
    addWidgetSectionTitle(widget, "最近 7 天 · 实际工时（非线性）", p)
    const days = getRecentWidgetDays(data, 7)
    const row = widget.addStack()
    row.layoutHorizontally()
    row.spacing = 4
    const cellWidth = Math.max(18, Math.floor((width - 24) / 7))
    const weekdays = ["一", "二", "三", "四", "五", "六", "日"]
    const barHeight = Math.round((width >= 320 ? 32 : 25) * largeWidgetScale())
    for (const day of days) {
        const cell = row.addStack()
        cell.layoutVertically()
        cell.centerAlignContent()
        cell.size = new Size(cellWidth, barHeight + 25)
        const weekday = cell.addText(weekdays[day.weekday] || "·")
        weekday.font = Font.systemFont(8)
        weekday.textColor = widgetColor(p.muted)
        const track = cell.addStack()
        track.layoutVertically()
        track.spacing = 0
        track.backgroundColor = widgetColor(p.track)
        track.cornerRadius = 4
        track.size = new Size(Math.max(12, cellWidth - 8), barHeight)
        const progress = widgetWorkBarProgress(day)
        const fillHeight = progress > 0 ? Math.max(3, Math.round(barHeight * progress)) : 0
        if (fillHeight > 0) {
            if (fillHeight < barHeight) track.addSpacer(barHeight - fillHeight)
            const fill = track.addStack()
            fill.backgroundColor = widgetColor(widgetDayBarColor(day, p, p.accent))
            fill.cornerRadius = 4
            fill.size = new Size(Math.max(12, cellWidth - 8), fillHeight)
        } else {
            track.addSpacer(barHeight)
        }
        const date = cell.addText(day.key.slice(-2))
        date.font = Font.mediumSystemFont(8)
        date.textColor = widgetColor(day.key === formatDateKey(now) ? widgetDayBarColor(day, p, p.accent) : p.text)
    }
}function addLargeAttendanceLine(parent, label, value, color, p, width) {
    const row = parent.addStack()
    row.layoutHorizontally()
    row.centerAlignContent()
    row.backgroundColor = widgetColor(p.cell)
    row.cornerRadius = 7
    row.setPadding(4, 7, 4, 7)
    row.size = new Size(width, 26)

    const title = row.addText(label)
    title.font = Font.systemFont(9)
    title.textColor = widgetColor(p.muted)
    title.lineLimit = 1

    row.addSpacer(4)
    const detail = row.addText(value)
    detail.font = Font.boldSystemFont(12)
    detail.textColor = widgetColor(color || p.text)
    detail.lineLimit = 1
    detail.minimumScaleFactor = 0.62
}

function renderLargeTodayPanel(widget, data, width, p) {
    const scale = largeWidgetScale()
    const panelHeight = Math.round(98 * scale)
    const gap = 8
    const heroWidth = Math.max(122, Math.floor((width - gap) * 0.42))
    const detailWidth = Math.max(120, width - heroWidth - gap)

    const panel = widget.addStack()
    panel.layoutHorizontally()
    panel.spacing = gap
    panel.size = new Size(width, panelHeight)

    const hero = panel.addStack()
    hero.layoutVertically()
    hero.backgroundColor = widgetColor(p.cell)
    hero.cornerRadius = 11
    hero.setPadding(7, 8, 7, 8)
    hero.size = new Size(heroWidth, panelHeight)

    const attendanceIssue = attendanceStatusLabel(data)
    const statusKicker = missingCheckout(data)
        ? checkoutWarningTitle(data) + "！" + (attendanceIssue ? " · " + attendanceIssue : "")
        : attendanceIssue || (!data || !data.ok || !data.hasClockIn ? "今日状态" : data.hasOutRecord && !data.targetReached ? "工时还差" : "目标时间")
    const kicker = hero.addText(statusKicker)
    kicker.font = Font.boldSystemFont(9)
    kicker.textColor = widgetColor(p.muted)
    kicker.lineLimit = 1

    let countdown
    if (!data || !data.ok) {
        countdown = hero.addText(data && data.cacheMiss ? "需要更新" : "暂不可用")
    } else if (!data.hasClockIn) {
        countdown = hero.addText("等待上班卡")
    } else if (!data.hasOutRecord && showsLiveCountdown(data)) {
        countdown = addLiveCountdown(hero, data, Font.boldSystemFont(25), p.accent)
    } else {
        countdown = hero.addText(missingCheckout(data) ? checkoutWarningTitle(data) : data.targetReached ? "考勤正常" : formatRemainCompact(data.remainingMinutes))
    }
    countdown.font = Font.boldSystemFont(25)
    countdown.textColor = widgetColor(missingCheckout(data) ? "#EF4444" : data && data.ok && data.hasOutRecord && !data.targetReached ? p.warning : p.accent)
    countdown.lineLimit = 1
    countdown.minimumScaleFactor = 0.55

    const captionRow = hero.addStack()
    captionRow.layoutHorizontally()
    captionRow.centerAlignContent()
    const caption = captionRow.addText(!data || !data.ok
        ? "请刷新考勤数据"
        : !data.hasClockIn
            ? "打卡后开始计时"
            : missingCheckout(data)
                ? "漏卡 · 已工作"
                : data.hasOutRecord
                    ? "实际工时"
                    : "已工作")
    caption.font = Font.mediumSystemFont(8)
    caption.textColor = widgetColor(missingCheckout(data) ? "#EF4444" : p.muted)
    caption.lineLimit = 1
    caption.minimumScaleFactor = 0.6
    if (data && data.ok && data.hasClockIn) {
        const elapsed = addLiveElapsedTimer(captionRow, data, Font.mediumSystemFont(8), missingCheckout(data) ? "#EF4444" : p.muted)
        elapsed.minimumScaleFactor = 0.45
    }

    hero.addSpacer(3)
    addStyledProgress(hero, data, Math.max(30, heroWidth - 16), p, 5)
    hero.addSpacer(3)
    const target = hero.addText(data && data.ok && data.targetTime
        ? "预计可下班  " + formatTime(data.targetTime)
        : "预计可下班  —")
    target.font = Font.boldSystemFont(8)
    target.textColor = widgetColor(p.text)
    target.lineLimit = 1
    target.minimumScaleFactor = 0.65

    const details = panel.addStack()
    details.layoutVertically()
    details.spacing = 4
    details.size = new Size(detailWidth, panelHeight)
    addLargeAttendanceLine(details, "上班打卡",
        data && data.ok && data.hasClockIn ? formatTime(data.inTime) : "待打卡",
        data && data.ok && data.hasClockIn ? p.good : p.muted, p, detailWidth)
    addLargeAttendanceLine(details, "可下班时间",
        data && data.ok && data.targetTime ? formatTime(data.targetTime) : "—",
        data && data.ok && data.targetTime ? p.accent : p.muted, p, detailWidth)
    addLargeAttendanceLine(details, "下班打卡",
        data && data.ok && data.hasOutRecord
            ? formatTime(data.latestOutTime)
            : missingCheckout(data) ? checkoutWarningTitle(data) : "待打卡",
        data && data.ok && data.hasOutRecord ? p.good
            : data && data.ok && data.targetReached ? "#EF4444" : p.muted,
        p, detailWidth)
}

function renderCyberLargeWidget(widget, data, width, p, showToday = true) {
    const model = getWidgetMonthModel(data)
    const scale = largeWidgetScale()
    if (showToday) {
        renderLargeTodayPanel(widget, data, width, p)
        widget.addSpacer(6)
    widget.addSpacer(null)
    }

    renderCyberWeekStrip(widget, data, width, p)
    widget.addSpacer(5)
    widget.addSpacer(null)
    addWidgetMonthNavigation(widget, model, width, p, "本月概览")
    renderLargeMonthStats(widget, model, width, p, Math.round((width >= 320 ? 40 : 36) * scale))
    widget.addSpacer(5)
    widget.addSpacer(null)
    renderLargeRecentLogs(widget, model, width, p, width >= 320 ? 4 : 3, Math.round((width >= 320 ? 21 : 17) * scale))
}

function renderFitnessWeekBars(widget, data, width, p, barHeightOverride = 72) {
    addWidgetSectionTitle(widget, "最近 7 天 · 实际工时（非线性）", p)
    const days = getRecentWidgetDays(data, 7)
    widget.addSpacer(3)
    const row = widget.addStack()
    row.layoutHorizontally()
    row.spacing = 6
    const barWidth = Math.max(12, Math.floor((width - 36) / 7))
    const scale = largeWidgetScale()
    const barHeight = Math.round(barHeightOverride * scale)
    const weekdays = ["一", "二", "三", "四", "五", "六", "日"]
    for (const day of days) {
        const column = row.addStack()
        column.layoutVertically()
        column.centerAlignContent()
        column.size = new Size(barWidth, barHeight + 27)
        const progress = widgetWorkBarProgress(day)
        const track = column.addStack()
        track.layoutVertically()
        track.spacing = 0
        track.backgroundColor = widgetColor(p.track)
        track.cornerRadius = 5
        track.size = new Size(barWidth, barHeight)
        const fillHeight = progress > 0 ? Math.max(3, Math.round(barHeight * progress)) : 0
        if (fillHeight > 0) {
            if (fillHeight < barHeight) track.addSpacer(barHeight - fillHeight)
            const fill = track.addStack()
            fill.backgroundColor = widgetColor(widgetDayBarColor(day, p, p.accent2))
            fill.cornerRadius = 5
            fill.size = new Size(barWidth, fillHeight)
        } else {
            track.addSpacer(barHeight)
        }
        const date = column.addText(String(Number(day.key.slice(-2))))
        date.font = Font.mediumSystemFont(8)
        date.textColor = widgetColor(day.key === formatDateKey(now) ? widgetDayBarColor(day, p, p.accent2) : p.text)
        const weekday = column.addText(weekdays[day.weekday] || "·")
        weekday.font = Font.systemFont(7)
        weekday.textColor = widgetColor(p.muted)
    }
}function renderFitnessLargeWidget(widget, data, width, p, showToday = true) {
    const model = getWidgetMonthModel(data)
    const scale = largeWidgetScale()
    if (showToday) {
        renderLargeTodayPanel(widget, data, width, p)
        widget.addSpacer(6)
        widget.addSpacer(null)
    }

    const workdayCount = model.workdays.length
    const recordedCount = model.normal + model.warnings + model.active
    const achievement = workdayCount ? model.normal / workdayCount : 0
    const coverage = workdayCount ? recordedCount / workdayCount : 0

    const ringSize = Math.round(72 * scale)
    const summary = widget.addStack()
    summary.layoutHorizontally()
    summary.centerAlignContent()
    summary.size = new Size(width, Math.round(78 * scale))
    // 大号主题：外圈表示本月达标率，内圈表示已有考勤记录的覆盖率。
    addFitnessRing(summary, data, ringSize, achievement, coverage)
    summary.addSpacer(10)

    const statsWidth = Math.max(100, width - ringSize - 10)
    const stats = summary.addStack()
    stats.layoutVertically()
    stats.spacing = 3
    stats.size = new Size(statsWidth, Math.round(78 * scale))

    addFitnessMetricLine(stats, "外圈 · 本月达标", model.normal + " / " + workdayCount + " 天", statsWidth, p.accent, 9)
    addFitnessProgressTrack(stats, statsWidth, achievement, p.accent, 5)
    addFitnessMetricLine(stats, "内圈 · 记录覆盖", Math.round(coverage * 100) + "%", statsWidth, p.accent2, 9)
    addFitnessProgressTrack(stats, statsWidth, coverage, p.accent2, 5)

    const footer = stats.addText("平均工时 " + model.average + "  ·  待核查 " + model.warnings + " 天")
    footer.font = Font.systemFont(8)
    footer.textColor = widgetColor(p.muted)
    footer.lineLimit = 1
    footer.minimumScaleFactor = 0.65

    widget.addSpacer(5)
    widget.addSpacer(null)
    renderFitnessWeekBars(widget, data, width, p, 42)
    widget.addSpacer(5)
    widget.addSpacer(null)
    renderLargeMonthStats(widget, model, width, p, Math.round(34 * scale))
}

function renderMinimalLargeWidget(widget, data, width, p, showToday = true) {
    const model = getWidgetMonthModel(data)
    const scale = largeWidgetScale()
    if (showToday) {
        renderLargeTodayPanel(widget, data, width, p)
        widget.addSpacer(6)
    widget.addSpacer(null)
    }

    addWidgetMonthNavigation(widget, model, width, p, "本月概览")
    const summary = widget.addStack()
    summary.layoutHorizontally()
    summary.centerAlignContent()
    summary.size = new Size(width, Math.round(56 * scale))
    const count = summary.addText(String(model.normal).padStart(2, "0"))
    count.font = Font.boldSystemFont(38)
    count.textColor = widgetColor(p.text)
    count.lineLimit = 1
    const slash = summary.addText(" / " + model.workdays.length)
    slash.font = Font.mediumSystemFont(16)
    slash.textColor = widgetColor(p.muted)

    const side = summary.addStack()
    side.layoutVertically()
    side.addSpacer(2)
    const caption = side.addText("本月达标天数")
    caption.font = Font.boldSystemFont(9)
    caption.textColor = widgetColor(p.muted)
    const average = side.addText("平均工时  " + model.average)
    average.font = Font.mediumSystemFont(9)
    average.textColor = widgetColor(p.text)
    const pending = side.addText("待核查  " + model.warnings + " 天")
    pending.font = Font.systemFont(8)
    pending.textColor = widgetColor(p.muted)

    widget.addSpacer(5)
    widget.addSpacer(null)
    renderLargeRecentLogs(widget, model, width, p, 3, Math.round(17 * scale))
    widget.addSpacer(5)
    widget.addSpacer(null)
    renderLargeWeekSummary(widget, model, width, p, Math.round(13 * scale), 4)
}

function widgetHeatmapCellColor(day, data) {
    if (!day || day.state === "future") return "#172A3B"
    if (!day.workday) return "#1B2B3B"
    if (day.state === "normal") return "#2F9D75"
    if (day.state === "active") return "#2F9CC7"
    if (day.state === "warning") {
        if (day.checkoutMissing) return "#C83D3D"
        const progress = widgetDayProgress(day, data)
        if (progress >= 0.75) return "#B77B37"
        if (progress >= 0.4) return "#80552F"
        return "#583D2A"
    }
    return "#3A5066"
}

function addWidgetHeatmapLegendItem(parent, color, label, p) {
    const item = parent.addStack()
    item.layoutHorizontally()
    item.centerAlignContent()
    const swatch = item.addStack()
    swatch.backgroundColor = widgetColor(color)
    swatch.cornerRadius = 2
    swatch.size = new Size(7, 7)
    item.addSpacer(3)
    const text = item.addText(label)
    text.font = Font.systemFont(8)
    text.textColor = widgetColor(p.muted)
    text.lineLimit = 1
}

function renderHeatmapLargeWidget(widget, data, width, p, showToday = true) {
    const scale = largeWidgetScale()
    if (showToday) {
        renderLargeTodayPanel(widget, data, width, p)
        widget.addSpacer(6)
        widget.addSpacer(null)
    }

    // 热力图保留整月矩阵；工作日顶部显示今天的打卡与实时倒计时。
    renderWidgetMonthCalendar(widget, data, width, "heatmap", {
        height: Math.round((showToday ? (width >= 320 ? 170 : 145) : (width >= 320 ? 240 : 195)) * scale),
        fontSize: 9,
        gap: 3,
        stretchRows: true
    })
}

function renderCyberWidget(widget, data, family, width, showToday = true) {
    const p = widgetStylePalette("cyber")
    const large = family === "large" || family === "extraLarge"
    const small = family === "small"
    addStyledHeader(widget, large && !showToday ? "本月考勤" : "今日考勤", p)
    if (!data || !data.ok) {
        widget.addSpacer(8)
        renderErrorBlock(widget, data || { error: "暂无考勤数据" })
        return
    }
    if (large) {
        renderCyberLargeWidget(widget, data, width, p, showToday)
        return
    }

    let headline
    if (data.hasClockIn && showsLiveCountdown(data)) {
        headline = addLiveCountdown(widget, data, Font.boldSystemFont(small ? 24 : 31), p.accent)
    } else {
        headline = widget.addText(data.hasClockIn
            ? (missingCheckout(data) ? checkoutWarningTitle(data) : data.targetReached ? "考勤正常" : formatRemainCompact(data.remainingMinutes))
            : "未打卡")
        headline.font = Font.boldSystemFont(small ? 24 : 31)
        headline.textColor = widgetColor(missingCheckout(data) ? "#EF4444" : p.accent)
        headline.lineLimit = 1
        headline.minimumScaleFactor = 0.62
    }

    if (data.hasClockIn) {
        addAttendanceElapsedLine(widget, data,
            missingCheckout(data) ? "漏卡 · 已工作" : data.hasOutRecord ? "实际工时" : "已工作",
            9, missingCheckout(data) ? "#EF4444" : p.muted)
    } else {
        const status = widget.addText(widgetStatusText(data))
        status.font = Font.mediumSystemFont(9)
        status.textColor = widgetColor(p.muted)
        status.lineLimit = 1
        status.minimumScaleFactor = 0.65
    }

    widget.addSpacer(large ? 7 : 6)
    addStyledProgress(widget, data, width, p, 4)
    widget.addSpacer(6)
    addStyledInfoRow(widget, [
        ["上班打卡", data.hasClockIn ? formatTime(data.inTime) : "—"],
        ["预计达标", data.targetTime ? formatTime(data.targetTime) : "—"],
        ["下班打卡", data.hasOutRecord ? formatTime(data.latestOutTime) : "—"]
    ], width, p, small ? 34 : 40)
}function renderFitnessWidget(widget, data, family, width, showToday = true) {
    const p = widgetStylePalette("fitness")
    const large = family === "large" || family === "extraLarge"
    const small = family === "small"
    addStyledHeader(widget, large && !showToday ? "本月考勤" : "今日考勤", p)
    if (!data || !data.ok) {
        widget.addSpacer(8)
        renderErrorBlock(widget, data || { error: "暂无考勤数据" })
        return
    }
    if (large) {
        renderFitnessLargeWidget(widget, data, width, p, showToday)
        return
    }

    const live = showsLiveCountdown(data)
    const row = widget.addStack()
    row.layoutHorizontally()
    row.centerAlignContent()
    const ringSize = small ? 58 : 78
    const infoWidth = Math.max(64, width - ringSize - 12)
    row.size = new Size(width, small ? 64 : 82)
    addFitnessRing(row, data, ringSize)
    row.addSpacer(12)

    const info = row.addStack()
    info.layoutVertically()
    info.size = new Size(infoWidth, small ? 62 : 80)

    if (small) {
        const caption = info.addText(live ? "距可下班" : "今日状态")
        caption.font = Font.systemFont(8)
        caption.textColor = widgetColor(p.muted)
        caption.lineLimit = 1
        if (live) {
            addLiveCountdown(info, data, Font.boldSystemFont(15), p.text)
        } else {
            const status = info.addText(missingCheckout(data) ? checkoutWarningTitle(data) : data.targetReached ? "考勤正常" : data.hasClockIn ? "工时不足" : "未打卡")
            status.font = Font.boldSystemFont(15)
            status.textColor = widgetColor(missingCheckout(data) ? "#EF4444" : p.text)
            status.lineLimit = 1
            status.minimumScaleFactor = 0.65
        }
        info.addSpacer(2)
        addFitnessMetricLine(info, "工时", widgetElapsedText(data) + "/" + CONFIG.TARGET_HOURS + "h", infoWidth, p.accent, 7, data.hasClockIn ? data : null, " / " + CONFIG.TARGET_HOURS + "h")
        addFitnessProgressTrack(info, infoWidth, widgetWorkProgress(data), missingCheckout(data) ? "#EF4444" : p.accent, 3)
        addFitnessMetricLine(info, "打卡", ((data.hasClockIn ? 1 : 0) + (data.hasOutRecord ? 1 : 0)) + "/2 次", infoWidth, p.accent2, 7)
        addFitnessProgressTrack(info, infoWidth, fitnessPunchProgress(data), missingCheckout(data) ? "#EF4444" : p.accent2, 3)
    } else {
        const countdownRow = info.addStack()
        countdownRow.layoutHorizontally()
        countdownRow.centerAlignContent()
        const caption = countdownRow.addText(live ? "距可下班" : "今日状态")
        caption.font = Font.systemFont(9)
        caption.textColor = widgetColor(p.muted)
        caption.lineLimit = 1
        countdownRow.addSpacer(5)
        if (live) {
            addLiveCountdown(countdownRow, data, Font.boldSystemFont(23), p.text)
        } else {
            const status = countdownRow.addText(widgetStatusText(data))
            status.font = Font.boldSystemFont(19)
            status.textColor = widgetColor(missingCheckout(data) ? "#EF4444" : p.text)
            status.lineLimit = 1
            status.minimumScaleFactor = 0.62
        }

        info.addSpacer(3)
        addFitnessMetricLine(info, "工时", widgetElapsedText(data) + " / " + CONFIG.TARGET_HOURS + "h", infoWidth, p.accent, 9, data.hasClockIn ? data : null, " / " + CONFIG.TARGET_HOURS + "h")
        addFitnessProgressTrack(info, infoWidth, widgetWorkProgress(data), missingCheckout(data) ? "#EF4444" : p.accent, 4)
        addFitnessMetricLine(info, "打卡", ((data.hasClockIn ? 1 : 0) + (data.hasOutRecord ? 1 : 0)) + " / 2 次", infoWidth, p.accent2, 9)
        addFitnessProgressTrack(info, infoWidth, fitnessPunchProgress(data), missingCheckout(data) ? "#EF4444" : p.accent2, 4)
    }

    if (small) {
        widget.addSpacer(4)
        const line = widget.addText("上班 " + (data.hasClockIn ? formatTime(data.inTime) : "—") + "  ·  下班 " + (data.hasOutRecord ? formatTime(data.latestOutTime) : "—"))
        line.font = Font.mediumSystemFont(8)
        line.textColor = widgetColor(p.muted)
        line.lineLimit = 1
        line.minimumScaleFactor = 0.6
        return
    }

    widget.addSpacer(7)
    addStyledInfoRow(widget, [
        ["上班", data.hasClockIn ? formatTime(data.inTime) : "--"],
        ["可下班", data.targetTime ? formatTime(data.targetTime) : "--"],
        ["下班", data.hasOutRecord ? formatTime(data.latestOutTime) : "--"]
    ], width, p, 38)
}function addMinimalMetricRow(widget, items, width, p, height = 42) {
    const row = widget.addStack()
    row.layoutHorizontally()
    row.size = new Size(width, height)
    const separatorWidth = 1
    const cellWidth = Math.floor((width - separatorWidth * 2) / 3)
    items.forEach((item, index) => {
        const cell = row.addStack()
        cell.layoutVertically()
        cell.centerAlignContent()
        cell.size = new Size(index === 2 ? width - separatorWidth * 2 - cellWidth * 2 : cellWidth, height)
        const label = cell.addText(item[0].toUpperCase())
        label.font = Font.mediumSystemFont(8)
        label.textColor = widgetColor(p.muted)
        label.lineLimit = 1
        cell.addSpacer(4)
        const value = cell.addText(item[1])
        value.font = Font.boldSystemFont(largeFontForMetric(height))
        value.textColor = widgetColor(p.text)
        value.lineLimit = 1
        value.minimumScaleFactor = 0.6
        if (index < 2) {
            const divider = row.addStack()
            divider.backgroundColor = widgetColor(p.track)
            divider.size = new Size(separatorWidth, Math.max(18, height - 8))
        }
    })
}

function largeFontForMetric(height) {
    return height >= 44 ? 14 : 12
}

function renderMinimalWidget(widget, data, family, width, showToday = true) {
    const p = widgetStylePalette("minimal")
    const large = family === "large" || family === "extraLarge"
    const small = family === "small"
    addStyledHeader(widget, large && !showToday ? "本月考勤" : "今日考勤", p)
    if (!data || !data.ok) {
        widget.addSpacer(8)
        const error = widget.addText(data && data.cacheMiss ? "需要更新" : "暂时不可用")
        error.font = Font.boldSystemFont(17)
        error.textColor = widgetColor(p.text)
        error.lineLimit = 1
        const detail = widget.addText(data && data.error || "运行脚本同步考勤")
        detail.font = Font.systemFont(9)
        detail.textColor = widgetColor(p.muted)
        detail.lineLimit = 3
        return
    }
    if (large) {
        renderMinimalLargeWidget(widget, data, width, p, showToday)
        return
    }

    widget.addSpacer(8)
    let headline
    if (data.hasClockIn && showsLiveCountdown(data)) {
        headline = addLiveCountdown(widget, data, Font.boldSystemFont(small ? 25 : 35), p.text)
    } else {
        headline = widget.addText(data.hasClockIn
            ? (missingCheckout(data) ? checkoutWarningTitle(data) : data.targetReached ? "考勤正常" : formatRemainCompact(data.remainingMinutes))
            : "未打卡")
        headline.font = Font.boldSystemFont(small ? 25 : 35)
        headline.textColor = widgetColor(missingCheckout(data) ? "#EF4444" : p.text)
        headline.lineLimit = 1
        headline.minimumScaleFactor = 0.62
    }

    if (data.hasClockIn) {
        addAttendanceElapsedLine(widget, data,
            missingCheckout(data) ? "漏卡 · 已工作" : data.hasOutRecord ? "实际工时" : "已工作",
            9, missingCheckout(data) ? "#EF4444" : p.muted)
    } else {
        const subtitle = widget.addText(getStatusMeta(data).subText)
        subtitle.font = Font.systemFont(9)
        subtitle.textColor = widgetColor(p.muted)
        subtitle.lineLimit = 1
    }

    if (small) {
        widget.addSpacer(5)
        const line = widget.addText((data.hasClockIn ? formatTime(data.inTime) : "--") + "  /  " + (data.targetTime ? formatTime(data.targetTime) : "--"))
        line.font = Font.mediumSystemFont(10)
        line.textColor = widgetColor(p.muted)
        line.lineLimit = 1
        return
    }

    widget.addSpacer(9)
    addMinimalMetricRow(widget, [
        ["上班", data.hasClockIn ? formatTime(data.inTime) : "--"],
        ["目标", data.targetTime ? formatTime(data.targetTime) : "--"],
        ["下班", data.hasOutRecord ? formatTime(data.latestOutTime) : "--"]
    ], width, p, 48)
}function getRecentWidgetDays(data, count) {
    const dates = Array.from({ length: count }, (_, index) => addDays(now, index - count + 1))
    const holidays = {}
    for (const year of new Set(dates.map(date => date.getFullYear()))) {
        holidays[year] = readAttendanceRecord("attendance-history-calendar-" + year)?.holidays
    }
    const checked = data && data.ok ? new Map([[formatDateKey(now), data]]) : new Map()
    return dates.map(date => buildAttendanceHistoryDay(date, holidays, checked))
}

function renderRecentHeatmapRow(widget, data, width, p, tileHeight = 30) {
    const days = getRecentWidgetDays(data, 7)
    const row = widget.addStack()
    row.layoutHorizontally()
    row.spacing = 3
    const tileWidth = Math.max(14, Math.floor((width - 18) / 7))
    const stateColors = { normal: p.good, warning: p.warning, active: p.accent, neutral: p.neutral }
    const todayKey = formatDateKey(now)
    const showTodayProgress = tileHeight >= 44
    for (const day of days) {
        const isToday = day.key === todayKey
        const tile = row.addStack()
        tile.layoutVertically()
        tile.centerAlignContent()
        tile.cornerRadius = 5
        tile.backgroundColor = widgetColor(isToday
            ? p.background2
            : !day.workday ? p.cell : widgetDayFillColor(day, p, p.accent))
        tile.size = new Size(tileWidth, tileHeight)
        if (isToday) {
            // 今日格不再只是普通状态色块：描边标识今天，底部进度条展示当日工时进度。
            tile.borderColor = widgetColor(day.checkoutMissing ? "#EF4444" : p.accent)
            tile.borderWidth = 1.5
        }

        // 每一行都占满格子宽度，并用左右弹性留白确保日期与状态符号真正居中。
        tile.addSpacer()
        const numberLine = tile.addStack()
        numberLine.layoutHorizontally()
        numberLine.centerAlignContent()
        numberLine.size = new Size(tileWidth, 12)
        numberLine.addSpacer()
        const number = numberLine.addText(String(Number(day.key.slice(-2))))
        number.font = Font.mediumSystemFont(8)
        number.textColor = widgetColor(isToday ? p.accent2 : p.text)
        number.centerAlignText()
        numberLine.addSpacer()

        const markLine = tile.addStack()
        markLine.layoutHorizontally()
        markLine.centerAlignContent()
        markLine.size = new Size(tileWidth, 11)
        markLine.addSpacer()
        const mark = markLine.addText(widgetDayMarker(day))
        mark.font = Font.boldSystemFont(8)
        mark.textColor = widgetColor(isToday ? widgetDayBarColor(day,p,p.accent) : p.text)
        mark.centerAlignText()
        markLine.addSpacer()

        if (isToday && showTodayProgress) {
            tile.addSpacer(2)
            const trackWidth = Math.max(8, tileWidth - 12)
            const track = tile.addStack()
            track.layoutHorizontally()
            track.backgroundColor = widgetColor(p.track)
            track.cornerRadius = 2
            track.size = new Size(trackWidth, 3)
            const progress = widgetDayProgress(day, data)
            const fillWidth = Math.max(0, Math.min(trackWidth, Math.round(trackWidth * progress)))
            if (fillWidth > 0) {
                const fill = track.addStack()
                fill.backgroundColor = widgetColor(widgetDayBarColor(day, p, p.accent2))
                fill.cornerRadius = 2
                fill.size = new Size(fillWidth, 3)
            }
            if (fillWidth < trackWidth) track.addSpacer(trackWidth - fillWidth)
        }
        tile.addSpacer()
    }
}

function renderHeatmapWidget(widget, data, family, width, showToday = true) {
    const p = widgetStylePalette("heatmap")
    const large = family === "large" || family === "extraLarge"
    const small = family === "small"
    addStyledHeader(widget, large ? (showToday ? "今日考勤" : "本月考勤") : "近 7 天考勤", p)
    if (!data || !data.ok) {
        widget.addSpacer(8)
        renderErrorBlock(widget, data || { error: "暂无考勤数据" })
        return
    }
    if (large) {
        renderHeatmapLargeWidget(widget, data, width, p, showToday)
        return
    }

    let headline
    if (data.hasClockIn && showsLiveCountdown(data)) {
        headline = addLiveCountdown(widget, data, Font.boldSystemFont(small ? 17 : 22), p.text)
    } else {
        headline = widget.addText(data.hasClockIn
            ? (missingCheckout(data) ? checkoutWarningTitle(data) : data.targetReached ? "考勤正常" : "还差 " + formatRemainText(data.remainingMinutes))
            : "等待上班卡")
        headline.font = Font.boldSystemFont(small ? 17 : 22)
        headline.textColor = widgetColor(missingCheckout(data) ? "#EF4444" : p.text)
        headline.lineLimit = 1
        headline.minimumScaleFactor = 0.65
    }
    if (data.hasClockIn) {
        addAttendanceElapsedLine(widget, data,
            missingCheckout(data) ? "漏卡 · 已工作" : data.hasOutRecord ? "实际工时" : "已工作",
            9, missingCheckout(data) ? "#EF4444" : p.muted)
    } else {
        const sub = widget.addText("今日未打卡")
        sub.font = Font.systemFont(9)
        sub.textColor = widgetColor(p.muted)
        sub.lineLimit = 1
    }
    widget.addSpacer(8)
    renderRecentHeatmapRow(widget, data, width, p, small ? 30 : 48)
    if (!small) {
        widget.addSpacer(7)
        addStyledProgress(widget, data, width, p, 4)
    }
}function renderStyledStatsWidget(widget, data, family, style, width, showHeader = true) {
    const p = widgetStylePalette(style)
    const large = family === "large" || family === "extraLarge"
    const count = large ? 14 : 7
    const days = getRecentWidgetDays(data, count)
    const workdays = days.filter(day => day.workday)
    const normal = workdays.filter(day => day.state === "normal").length
    const warnings = workdays.filter(isWidgetPendingWarning).length
    const abnormal = workdays.filter(isWidgetReviewedAbnormal).length
    const recorded = workdays.filter(day => ["normal", "warning", "active"].includes(day.state)).length
    const achievement = workdays.length ? normal / workdays.length : 0
    const coverage = workdays.length ? recorded / workdays.length : 0
    const title = "近 " + count + " 天考勤记录"
    if (showHeader) addStyledHeader(widget, title, p)
    else addWidgetSectionTitle(widget, title, p)
    widget.addSpacer(large ? 8 : 6)
    if (large) widget.addSpacer(null)
    if (style === "fitness") {
        const row = widget.addStack()
        row.layoutHorizontally()
        row.centerAlignContent()
        addFitnessRing(row, data, large ? 78 : 58, achievement, coverage)
        row.addSpacer(10)
        const summary = row.addStack()
        summary.layoutVertically()
        const total = summary.addText(normal + " / " + workdays.length)
        total.font = Font.boldSystemFont(large ? 28 : 23)
        total.textColor = widgetColor(p.text)
        const label = summary.addText("工作日达标")
        label.font = Font.systemFont(8)
        label.textColor = widgetColor(p.accent)
        const warn = summary.addText("记录覆盖 " + Math.round(coverage * 100) + "% · 待核查 " + warnings + " · 已核异常 " + abnormal)
        warn.font = Font.systemFont(9)
        warn.textColor = widgetColor(p.accent2)
    } else {
        const total = widget.addText(style === "cyber" ? String(normal).padStart(2, "0") + " / " + count : normal + " 天达标")
        total.font = Font.boldSystemFont(large ? 30 : 24)
        total.textColor = widgetColor(p.accent)
        total.lineLimit = 1
        const detail = widget.addText("待核查 " + warnings + " 天 · 已核异常 " + abnormal + " 天")
        detail.font = Font.systemFont(9)
        detail.textColor = widgetColor(p.muted)
        detail.lineLimit = 1
    }
    widget.addSpacer(large ? 9 : 7)
    if (large) widget.addSpacer(null)
    const rowCount = large ? 2 : 1
    for (let rowIndex = 0; rowIndex < rowCount; rowIndex++) {
        const rowDays = days.slice(rowIndex * 7, rowIndex * 7 + 7)
        if (!rowDays.length) continue
        const row = widget.addStack()
        row.layoutHorizontally()
        row.spacing = 4
        const tileWidth = Math.floor((width - 24) / 7)
        for (const day of rowDays) {
            const tile = row.addStack()
            tile.layoutVertically()
            tile.centerAlignContent()
            tile.cornerRadius = 5
            tile.size = new Size(tileWidth, large ? 31 : 38)
            const colors = { normal: p.good, warning: p.warning, active: p.accent, neutral: p.neutral }
            tile.backgroundColor = widgetColor(day.workday ? widgetDayFillColor(day, p, p.accent) : p.cell)
            const date = tile.addText(day.key.slice(-2))
            date.font = Font.mediumSystemFont(8)
            date.textColor = widgetColor(p.text)
            const mark = tile.addText(widgetDayMarker(day))
            mark.font = Font.boldSystemFont(8)
            mark.textColor = widgetColor(p.text)
        }
        if (rowIndex < rowCount - 1) {
            widget.addSpacer(4)
            if (large) widget.addSpacer(null)
        }
    }
}

async function renderStyledWidget(widget, data, family, style, width, layout, calendarOnly = false) {
    const contentWidth = width || mediumWidgetContentWidth(10)
    const large = family === "large" || family === "extraLarge"

    if (large && layout === "stats") {
        const p = widgetStylePalette(style)
        if (!calendarOnly) {
            addStyledHeader(widget, "今日考勤", p)
            if (data && data.ok) {
                renderLargeTodayPanel(widget, data, contentWidth, p)
            } else {
                renderErrorBlock(widget, data || { error: "暂无考勤数据" })
            }
            widget.addSpacer(6)
            widget.addSpacer(null)
            renderStyledStatsWidget(widget, data, family, style, contentWidth, false)
        } else {
            renderStyledStatsWidget(widget, data, family, style, contentWidth, true)
        }
        return
    }

    if (layout === "stats") {
        renderStyledStatsWidget(widget, data, family, style, contentWidth)
    } else if (style === "cyber") {
        renderCyberWidget(widget, data, family, contentWidth, !calendarOnly)
    } else if (style === "fitness") {
        renderFitnessWidget(widget, data, family, contentWidth, !calendarOnly)
    } else if (style === "heatmap") {
        renderHeatmapWidget(widget, data, family, contentWidth, !calendarOnly)
    } else {
        renderMinimalWidget(widget, data, family, contentWidth, !calendarOnly)
    }
}


// ==================== 功能 4：桌面小组件 ====================

/**
 * 创建今日打卡组件，按桌面或锁屏尺寸渲染
 *
 * @param data 今日打卡摘要
 * @param previewFamily 手动预览的组件尺寸
 * @return 已配置外观、点击链接和刷新时间的小组件
 * @author Kai
 * @date 2026/11/25 13:00
 */

/** Rest-day layout uses local history, never a fabricated today's clock-in. */
function restWidgetDateLabel(date) {
    return (date.getMonth() + 1) + "/" + date.getDate() + " 周" + "日一二三四五六"[date.getDay()]
}

function restWidgetGreeting(date, holidays) {
    const kind = historyDayKind(date, holidays)
    const daily = readAttendanceRecord("china-workday-" + formatDateKey(date))
    if (daily?.type === 2 || kind.kind === "holiday") return "假日愉快"
    return date.getDay() === 6 ? "周末愉快" : date.getDay() === 0 ? "享受周末" : "今日休息"
}

function restWidgetNextWorkday(date, holidays) {
    let estimated = false
    for (let offset = 1; offset <= 21; offset++) {
        const candidate = addDays(date, offset)
        const key = formatDateKey(candidate)
        const daily = readAttendanceRecord("china-workday-" + key)
        const year = holidays[candidate.getFullYear()]
        const freshDaily = daily && typeof daily.isWorkday === "boolean" &&
            Date.now() - daily.savedAt < CONFIG.HOLIDAY_CACHE_HOURS * 3600000
        if (!freshDaily && !year) estimated = true
        const workday = freshDaily ? daily.isWorkday : historyDayKind(candidate, holidays).workday
        if (workday) return { date: candidate, estimated }
    }
    return { date: null, estimated: true }
}

function restWidgetRefreshDate(date, next) {
    const tomorrow = addDays(date, 1)
    // Refresh the greeting on each rest day, even during long holidays.
    if (!next?.date || formatDateKey(next.date) === formatDateKey(tomorrow)) return morningRefreshOn(tomorrow)
    tomorrow.setHours(0, 0, 30, 0)
    return tomorrow
}

function restWidgetText(parent, value, size, color, bold = false) {
    const t = parent.addText(String(value))
    t.font = bold ? Font.boldSystemFont(size) : Font.mediumSystemFont(size)
    t.textColor = widgetColor(color)
    t.lineLimit = 1
    t.minimumScaleFactor = 0.65
    return t
}

function restWidgetSummary(days) {
    const workdays = days.filter(day => day.workday)
    const normal = workdays.filter(day => day.state === "normal" && !isWidgetReviewedAbnormal(day)).length
    const recorded = workdays.filter(day => day.state !== "neutral").length
    const settled = workdays.filter(day => Number.isFinite(day.workedMs))
    return { total: workdays.length, normal, recorded,
        warnings: workdays.filter(isWidgetPendingWarning).length,
        abnormal: workdays.filter(isWidgetReviewedAbnormal).length,
        average: settled.length ? formatShortDuration(settled.reduce((sum, day) => sum + day.workedMs, 0) / settled.length) : "—" }
}

function addRestWidgetNext(parent, next, p, size = 10) {
    const prefix = next.estimated ? "预计下个工作日" : "下个工作日"
    restWidgetText(parent, prefix + " · " + (next.date ? restWidgetDateLabel(next.date) : "待确认"), size, p.muted)
}

function renderRestDayWidget(widget, data, family, style, width, layout, greeting, next) {
    const p = widgetStylePalette(style)
    const large = family === "large" || family === "extraLarge"
    const small = family === "small"
    const recent = restWidgetSummary(getRecentWidgetDays(data, 7))
    // Small/medium summaries always use the current period, independent of a large widget's selected month.
    const month = small ? restWidgetSummary(getWidgetMonthModel(data, true).days) : null
    const header = widget.addStack()
    header.layoutHorizontally()
    header.centerAlignContent()
    restWidgetText(header, greeting, small ? 11 : 14, p.accent, true)
    header.addSpacer()
    restWidgetText(header, restWidgetDateLabel(now), 9, p.muted)
    widget.addSpacer(small ? 4 : 5)

    if (large) {
        const intro = widget.addStack()
        intro.layoutHorizontally()
        intro.centerAlignContent()
        restWidgetText(intro, "享受属于自己的时间", 14, p.text, true)
        intro.addSpacer()
        addRestWidgetNext(intro, next, p, 9)
        widget.addSpacer(5)
        widget.addSpacer(null)
        if (layout === "stats") {
            renderStyledStatsWidget(widget, data, family, style, width, false)
        } else if (style === "cyber") {
            renderCyberLargeWidget(widget, data, width, p, false)
        } else if (style === "fitness") {
            renderFitnessLargeWidget(widget, data, width, p, false)
        } else if (style === "minimal") {
            renderMinimalLargeWidget(widget, data, width, p, false)
        } else {
            // Keep full-month navigation and leave room for the holiday header.
            renderWidgetMonthCalendar(widget, data, width, "heatmap", {
                height: Math.round((width >= 320 ? 204 : 170) * largeWidgetScale()),
                fontSize: 9, gap: 3, stretchRows: true
            })
        }
        return
    }

    if (small) {
        widget.addSpacer(null)
        if (style === "fitness") {
            const row = widget.addStack()
            row.layoutHorizontally()
            row.centerAlignContent()
            const ringSize = Math.min(58, Math.floor(width * 0.46))
            addFitnessRing(row, data, ringSize,
                month.total ? month.normal / month.total : 0,
                month.total ? month.recorded / month.total : 0)
            row.addSpacer(5)
            const detail = row.addStack()
            detail.layoutVertically()
            restWidgetText(detail, month.total ? Math.round(month.normal / month.total * 100) + "%" : "—", 19, p.text, true)
            restWidgetText(detail, "本月达标", 9, p.muted)
            restWidgetText(detail, month.normal + "/" + month.total + " 天", 9, p.accent)
        } else if (style === "heatmap") {
            restWidgetText(widget, "近7天 · " + recent.normal + "天达标", 12, p.text, true)
            widget.addSpacer(4)
            renderRecentHeatmapRow(widget, data, width, p, 29)
        } else {
            restWidgetText(widget, "休息日", 23, p.text, true)
            restWidgetText(widget, "今天不必赶时间", 10, p.muted)
            widget.addSpacer(3)
            restWidgetText(widget, style === "minimal" ? "本月平均 " + month.average : "本月达标 " + month.normal + "/" + month.total + " 天", 10, p.accent, true)
        }
        widget.addSpacer(null)
        addRestWidgetNext(widget, next, p, 9)
        return
    }

    const summary = widget.addStack()
    summary.layoutHorizontally()
    summary.centerAlignContent()
    if (style === "fitness") {
        addFitnessRing(summary, data, 45, recent.total ? recent.normal / recent.total : 0,
            recent.total ? recent.recorded / recent.total : 0)
        summary.addSpacer(7)
    }
    const left = summary.addStack()
    left.layoutVertically()
    restWidgetText(left, "近7天平均工时", 9, p.muted)
    restWidgetText(left, recent.average, 20, p.text, true)
    summary.addSpacer()
    const right = summary.addStack()
    right.layoutVertically()
    restWidgetText(right, "工作日达标", 9, p.muted)
    restWidgetText(right, recent.normal + " / " + recent.total + " 天", 17, p.accent, true)
    widget.addSpacer(5)
    renderRecentHeatmapRow(widget, data, width, p, 31)
    widget.addSpacer(null)
    const footer = widget.addStack()
    footer.layoutHorizontally()
    footer.centerAlignContent()
    const pending = recent.warnings + recent.abnormal
    restWidgetText(footer, pending ? "待核查 " + recent.warnings + " · 异常 " + recent.abnormal : "今天不必赶时间", 9, p.muted)
    footer.addSpacer()
    addRestWidgetNext(footer, next, p, 9)
}

async function createWidget(data, previewFamily, previewStyle, previewTransparent, workdayOverride) {
  WIDGET_RENDER_STATE.transparent = false
  WIDGET_RENDER_STATE.at = Date.now()
  // 管理页预览时，显式选择的尺寸优先；真正由桌面运行时则使用 config.widgetFamily。
  const requestedFamily = previewFamily || config.widgetFamily || "medium"
  // Portrait XL is taller than large; reuse the existing adaptive calendar layout.
  const family = requestedFamily === "extraLargePortrait" ? "large" : requestedFamily
  const isAccessory = family.indexOf("accessory") === 0
  const isPreview = !!previewFamily && !config.runsInWidget
  const layout = config.runsInWidget ? readWidgetLayout(args.widgetParameter) : null
  const hasCalendar = family === "large" || family === "extraLarge"
  const statsOnly = layout === "stats" && family === "medium"
  const style = widgetStyleForFamily(family, previewStyle)
  const widget = new ListWidget()
  const workday = typeof workdayOverride === "boolean" ? workdayOverride : await isChinaWorkday(now)
  WIDGET_RENDER_STATE.at = Date.now()
  const calendarOnly = statsOnly
  const reviewed = workday ? todayNormalReview() : null
  if (reviewed) {
    const p = widgetStylePalette(style)
    if (!isAccessory) {
      applyWidgetStyleBackground(widget, style, family, isPreview ? previewTransparent : undefined)
      widget.setPadding(8, 12, 8, 12)
      addStyledHeader(widget, "今日考勤", p)
    }
    const status = widget.addText("✓ " + normalReviewLabel(reviewed))
    status.font = Font.boldSystemFont(isAccessory ? 12 : 16)
    if (!isAccessory) status.textColor = widgetColor(p.good)
    if (!isAccessory) {
      widget.addSpacer(4)
      const sub = widget.addText(reviewed.decision === "team" ? "今天无需打卡" : "今日已人工核实")
      sub.font = Font.systemFont(11); sub.textColor = widgetColor(p.muted)
      if (hasCalendar) {
        widget.addSpacer(6)
        renderWidgetMonthCalendar(widget, data, Math.max(250, homeScreenWidgetWidth("large") - 32), style)
      } else if (statsOnly) {
        widget.addSpacer(5); renderStyledStatsWidget(widget, data, family, style, mediumWidgetContentWidth(12), false)
      }
    }
    widget.url = getWeeklyAttendanceUrl()
    widget.refreshAfterDate = new Date(now.getFullYear(), now.getMonth(), now.getDate()+1, 0, 1)
    return widget
  }
  if (!workday) {
    const restData = { ok: true, isRestDay: true }
    if (isAccessory) {
      // Lock-screen complications intentionally remain empty on rest days.
      widget.refreshAfterDate = morningRefreshOn(addDays(now, 1))
    } else {
      // Use annual/daily holiday caches; without coverage, label the next workday as estimated.
      const years = new Set([now.getFullYear(), addDays(now, 21).getFullYear()])
      const holidays = {}
      for (const year of years) {
        const cached = readAttendanceRecord("attendance-history-calendar-" + year)
        if (cached?.holidays) holidays[year] = cached.holidays
      }
      const next = restWidgetNextWorkday(now, holidays)
      widget.refreshAfterDate = restWidgetRefreshDate(now, next)
      widget.url = getWeeklyAttendanceUrl()
      if (layout === "controls" && ["small", "medium"].includes(family)) {
        renderAttendanceControls(widget, restData, family, style, isPreview ? previewTransparent : undefined)
      } else {
        applyWidgetStyleBackground(widget, style, family, isPreview ? previewTransparent : undefined)
        if (family === "small") widget.setPadding(7, 10, 7, 10)
        else if (hasCalendar) widget.setPadding(5, 16, 5, 16)
        else widget.setPadding(10, 12, 10, 12)
        const width = family === "small" ? Math.floor(homeScreenWidgetWidth("medium") / 2 - 20)
          : hasCalendar ? Math.max(250, homeScreenWidgetWidth("large") - 32) : mediumWidgetContentWidth(12)
        renderRestDayWidget(widget, restData, family, style, width, layout, restWidgetGreeting(now, holidays), next)
      }
    }
    recordWidgetDiagnostic(widget,restData,family,style,layout)
    return widget
  }
  if (layout === "controls" && ["small", "medium"].includes(family)) {
    renderAttendanceControls(widget, data, family, style, isPreview ? previewTransparent : undefined)
    widget.url = getWeeklyAttendanceUrl()
    widget.refreshAfterDate = getNextWidgetRefreshDate(data, true)
    recordWidgetDiagnostic(widget,data,family,style,layout)
    return widget
  }

  const transparentApplied = !isAccessory && applyWidgetStyleBackground(widget, style, family, isPreview ? previewTransparent : undefined)
  if (missingCheckout(data) && workday && !isAccessory) {
    // Keep transparent style while retaining red status/progress and explicit warnings.
    if (!transparentApplied) {
      widget.backgroundGradient = null
      widget.backgroundColor = widgetColor(style === "minimal" ? "#FDE8E7" : "#481D24")
    }
    if (statsOnly) {
      const alert = widget.addText("⚠ " + checkoutWarningTitle(data) + "！"); alert.font = Font.boldSystemFont(14); alert.textColor = widgetColor("#EF4444"); widget.addSpacer(3)
    }
  }

  if (family === "accessoryRectangular") {
    renderAccessoryRectangular(widget, data)
  } else if (family === "accessoryCircular") {
    renderAccessoryCircular(widget, data)
  } else if (family === "accessoryInline") {
    renderAccessoryInline(widget, data)
  } else if (family === "small") {
    // 小号正方形：上下留白减半，避免内容被纵向 padding 挤压。
    widget.setPadding(7, 10, 7, 10)
    await renderStyledWidget(widget, data, family, style, Math.floor(homeScreenWidgetWidth("medium") / 2 - 20), layout)
  } else if (hasCalendar) {
    // 大号 / 特大号月历：上下留白减半，保留左右安全边距，让日历和今日信息更舒展。
    widget.setPadding(5, 16, 5, 16)
    const largeWidth = Math.max(250, homeScreenWidgetWidth("large") - 32)
    await renderStyledWidget(widget, data, family, style, largeWidth, layout, calendarOnly)
  } else if (statsOnly) {
    widget.setPadding(15, 12, 15, 12)
    renderStyledStatsWidget(widget, data, family, style, mediumWidgetContentWidth(12))
  } else {
    widget.setPadding(15, 12, 15, 12)
    await renderStyledWidget(widget, data, family, style, mediumWidgetContentWidth(12), layout)
  }

  const opensHistory = statsOnly || family === "medium" || hasCalendar
  widget.url = opensHistory ? getWeeklyAttendanceUrl() : getWidgetUrl()
  widget.refreshAfterDate = getNextWidgetRefreshDate(
      data, !calendarOnly && !isAccessory
  )
  recordWidgetDiagnostic(widget,data,family,style,layout)
  return widget
}

/**
 * 解析组件参数，空参数沿用各尺寸默认布局。
 *
 * @param raw Scriptable 中填写的组件参数
 * @return today、stats 或 null
 * @author Kai
 * @date 2026/11/25 11:28
 */
// Optional control widget: does not crowd the four existing visual themes.
function renderAttendanceControls(widget, data, family, style, previewTransparent) {
    applyWidgetStyleBackground(widget, style, family, previewTransparent)
    const p = widgetStylePalette(style)
    widget.setPadding(10, 12, 10, 12)
    const heading = widget.addStack()
    heading.layoutHorizontally()
    heading.centerAlignContent()
    const title = heading.addText("考勤控制")
    title.font = Font.boldSystemFont(13)
    title.textColor = widgetColor(p.text)
    heading.addSpacer()
    addNativeClock(heading, Font.mediumSystemFont(9), p.muted)
    widget.addSpacer(5)
    if (data && data.ok && data.hasClockIn && showsLiveCountdown(data)) {
        const status = widget.addStack()
        status.layoutHorizontally()
        status.centerAlignContent()
        const label = status.addText("距可下班")
        label.font = Font.boldSystemFont(12)
        label.textColor = widgetColor(p.muted)
        status.addSpacer(5)
        addLiveCountdown(status, data, Font.boldSystemFont(12), p.accent)
    } else {
        const status = widget.addText(widgetStatusText(data))
        status.font = Font.boldSystemFont(12)
        status.textColor = widgetColor(missingCheckout(data) ? "#EF4444" : p.text)
        status.lineLimit = 1
        status.minimumScaleFactor = 0.65
    }
    if (data && data.ok && data.hasClockIn) {
        widget.addSpacer(3)
        addAttendanceElapsedLine(widget, data,
            missingCheckout(data) ? "漏卡 · 已工作" : data.hasOutRecord ? "实际工时" : "已工作",
            9, missingCheckout(data) ? "#EF4444" : p.muted)
    }
    widget.addSpacer()
    const prefs = readAttendancePreferences()
    const controls = widget.addStack()
    controls.layoutVertically()
    controls.spacing = 4
    if (typeof controls.addRefreshButton === "function" &&
        typeof controls.addToggle === "function" && Number.parseInt(Device.systemVersion(), 10) >= 17) {
        controls.addRefreshButton("刷新考勤")
        if (CONFIG.USERNAME) controls.addToggle("提前提醒", prefs.remindMinutes > 0, { id: "attendance-reminder" })
    } else {
        const refresh = controls.addText("刷新考勤")
        refresh.font = Font.mediumSystemFont(12)
        refresh.textColor = widgetColor(p.accent)
        refresh.url = getWidgetUrl()
        const settings = controls.addText("提醒设置 ›")
        settings.font = Font.mediumSystemFont(12)
        settings.textColor = widgetColor(p.muted)
        settings.url = getWeeklyAttendanceUrl()
    }
}

async function updateWidgetAdvanceReminder(enabled, data) {
    const previous = readAttendancePreferences()
    if (enabled === (previous.remindMinutes > 0)) return
    const key = "attendance-helper-last-advance-minutes"
    const saved = Number(readKeychainValue(key))
    const minutes = enabled ? ([5, 15, 30, 45, 60].includes(saved) ? saved : CONFIG.NEAR_MINUTES) : 0
    if (!enabled) Keychain.set(key, String(previous.remindMinutes))
    Keychain.set("attendance-helper-preferences-v1", JSON.stringify({ ...previous, remindMinutes: minutes }))
    // Only the advance notification is affected, never the checkout-due or missed-card warning.
    await Notification.removePending(["attendance-helper-upcoming-work"])
    const scheduledKey = "schedule9-" + formatDateKey(now)
    if (Keychain.contains(scheduledKey)) Keychain.remove(scheduledKey)
    if (enabled && data && data.ok && data.hasClockIn && !data.hasOutRecord &&
        data.targetTime && data.targetTime.getTime() > Date.now()) {
        await handleScheduleNineHours(data)
    }
}

function readWidgetLayout(raw) {
    const layout = typeof raw === "string" ? raw.trim().toLowerCase() : ""
    return ["today", "stats", "controls"].includes(layout) ? layout : null
}

/**
 * 锁屏矩形第二行以外的状态句
 *
 * @param data 打卡摘要
 * @return 一行状态
 * @author Kai
 * @date 2026/11/19 20:50
 */
function getLockScreenInlineText(data) {
  if (!data || !data.ok) {
    return "打卡数据需更新"
  }
  if (!data.hasClockIn) {
    return "今日未打卡"
  }

  if (data.hasOutRecord) {
    if (data.targetReached) {
      return "打卡正常 · 下班卡 " + formatTime(data.latestOutTime)
    }
    return data.remainingMinutes > 0
        ? formatRemainTitle(data.remainingMinutes)
        : "工时不足"
  }

  if (data.targetReached) {
    return confirmedMissedCheckout() ? "⚠ 已确认漏卡 · 已使用一次漏卡机会" : "⚠ 未打下班卡，请立即打卡"
  }
  return data.remainingMinutes > 0
      ? formatRemainTitle(data.remainingMinutes) + "可下班"
      : "已满 9 小时"
}

/**
 * 锁屏圆形里的短状态
 *
 * @param data 打卡摘要
 * @return 短文本
 * @author Kai
 * @date 2026/11/19 20:50
 */
function getLockScreenShortText(data) {
  if (!data || !data.ok) {
    return "更新"
  }
  if (!data.hasClockIn) {
    return "未打卡"
  }

  if (data.hasOutRecord) {
    if (data.targetReached) {
      return "正常"
    }
    return data.remainingMinutes > 0 ? formatRemainCompact(data.remainingMinutes) : "不足"
  }

  if (data.targetReached) {
    return confirmedMissedCheckout() ? "已漏卡" : "⚠ 漏卡"
  }
  return data.remainingMinutes > 0 ? formatRemainCompact(data.remainingMinutes) : "可下班"
}

/**
 * 未到应走时间时，用系统倒计时显示当前时间到应走时间
 *
 * 到点后改成文字，避免系统倒计时过点后继续往上加。
 *
 * @param widget 锁屏组件
 * @param data 打卡摘要
 * @param fallbackText 不倒计时时显示的文字
 * @return 日期元素或文字元素
 * @author Kai
 * @date 2026/11/25 10:53
 */
function addLockScreenCountdown(widget, data, fallbackText) {
  if (showsLiveCountdown(data)) {
    return addLiveCountdown(widget, data, Font.boldSystemFont(13), "#FFFFFF")
  }

  return widget.addText(fallbackText)
}

/**
 * 根据有效上班卡和当前时刻判断是否显示距可下班倒计时
 *
 * @param data 打卡摘要
 * @return 需要跟着当前时间倒计时时返回 true
 * @author Kai
 * @date 2026/11/24 17:59
 */
function showsLiveCountdown(data) {
    // 倒计时以当前时间为准，下班卡只用于结算工时。
    return !!(data && data.ok && data.hasClockIn
        && !data.hasOutRecord && data.targetTime && data.targetTime.getTime() > Date.now())
}

/**
 * 画一个走到应走时间就停的系统倒计时
 *
 * @param parent 父级组件或堆栈
 * @param data 打卡摘要
 * @param font 字体
 * @param color 颜色
 * @return 倒计时元素
 * @author Kai
 * @date 2026/11/23 18:29
 */
function addLiveCountdown(parent, data, font, color) {
  return addNativeTimer(parent, data && data.targetTime, font, color || "#FFFFFF")
}

/**
 * 锁屏矩形：第一行倒计时或状态，第二行上下班时间，第三行快照时间
 *
 * @param widget 锁屏组件
 * @param data 打卡摘要
 * @author Kai
 * @date 2026/11/19 20:50
 */
function renderAccessoryRectangular(widget, data) {
  widget.setPadding(0, 0, 0, 0)

  const title = addLockScreenCountdown(widget, data, getLockScreenInlineText(data))
  if (missingCheckout(data)) title.textColor = widgetColor("#EF4444")
  title.font = Font.boldSystemFont(13)
  title.lineLimit = 1
  title.minimumScaleFactor = 0.65

  widget.addSpacer(2)

  const times = data && data.ok && data.hasClockIn
      ? "上班卡 " + formatTime(data.inTime) + " · 下班卡 " + (data.hasOutRecord ? formatTime(data.latestOutTime) : "未打")
      : "运行更新打卡快捷指令"
  const detail = widget.addText(times)
  detail.font = Font.systemFont(10)
  detail.lineLimit = 1
  detail.minimumScaleFactor = 0.65

  if (data && data.ok) {
    const updated = widget.addStack()
    updated.layoutHorizontally()
    updated.centerAlignContent()
    if (data.hasClockIn) {
      const label = updated.addText(data.hasOutRecord ? "工时" : "已工作")
      label.font = Font.systemFont(9)
      label.textColor = widgetColor("#B8C6D8")
      label.lineLimit = 1
      updated.addSpacer(3)
      const elapsed = addLiveElapsedTimer(updated, data, Font.systemFont(9), "#FFFFFF")
      elapsed.minimumScaleFactor = 0.45
      updated.addSpacer()
    }
    const stamp = updated.addText("更新 " + getSnapshotUpdatedText(data))
    stamp.font = Font.systemFont(8)
    stamp.textColor = widgetColor("#B8C6D8")
    stamp.lineLimit = 1
  }
}

/**
 * 锁屏圆形：只放倒计时或短状态
 *
 * @param widget 锁屏组件
 * @param data 打卡摘要
 * @author Kai
 * @date 2026/11/19 20:50
 */
function renderAccessoryCircular(widget, data) {
  widget.setPadding(0, 0, 0, 0)
  widget.addSpacer()

  const text = addLockScreenCountdown(widget, data, getLockScreenShortText(data))
  if (missingCheckout(data)) text.textColor = widgetColor("#EF4444")
  text.font = Font.boldSystemFont(15)
  text.centerAlignText()
  text.lineLimit = 1
  text.minimumScaleFactor = 0.5

  widget.addSpacer()
}

/**
 * 锁屏日期上方的单行
 *
 * @param widget 锁屏组件
 * @param data 打卡摘要
 * @author Kai
 * @date 2026/11/19 20:50
 */
function renderAccessoryInline(widget, data) {
  const text = addLockScreenCountdown(widget, data, getLockScreenInlineText(data))
  if (missingCheckout(data)) text.textColor = widgetColor("#EF4444")
  text.font = Font.systemFont(12)
  text.lineLimit = 1
  text.minimumScaleFactor = 0.65
}


// ==================== 小号组件 ====================

/**
 * 在小号组件中纵向显示当前状态与两张打卡记录
 *
 * @param widget 小号桌面组件
 * @param data 今日打卡摘要
 * @author Kai
 * @date 2026/11/24 17:47
 */
async function renderSmallWidget(widget, data) {
  addCompactHeader(widget, "打卡")

  widget.addSpacer(5)

  if (!data.ok) {
    const t = widget.addText(data.cacheMiss ? "需要更新" : "加载失败")
    t.font = Font.boldSystemFont(15)
    t.textColor = widgetColor("#FCA5A5")
    t.lineLimit = 1

    widget.addSpacer(4)

    const e = widget.addText(data.error || "接口异常")
    e.font = Font.systemFont(10)
    e.textColor = widgetColor("#9CA3AF")
    e.lineLimit = 3
    e.minimumScaleFactor = 0.7

    return
  }

  const meta = getStatusMeta(data)

  if (showsLiveCountdown(data)) {
    const status = addLiveCountdown(widget, data, Font.boldSystemFont(18), meta.color)
    status.minimumScaleFactor = 0.65
  } else {
    const status = widget.addText(meta.shortText)
    status.font = Font.boldSystemFont(18)
    status.textColor = widgetColor(meta.color)
    status.lineLimit = 1
    status.minimumScaleFactor = 0.65
  }

  widget.addSpacer(4)

  if (data.hasClockIn) {
    addAttendanceElapsedLine(widget, data,
        missingCheckout(data) ? "漏卡 · 已工作" : data.hasOutRecord ? "实际工时" : "已工作",
        10, missingCheckout(data) ? "#FCA5A5" : "#D1D5DB")
  } else {
    const sub = widget.addText(meta.subText)
    sub.font = Font.systemFont(11)
    sub.textColor = widgetColor("#D1D5DB")
    sub.lineLimit = 1
    sub.minimumScaleFactor = 0.65
  }

    // 把剩余高度留给状态和打卡记录之间，避免底部堆积空白。
    widget.addSpacer()

  addMiniLine(
      widget,
      "上班卡",
      data.hasClockIn ? formatTime(data.inTime) : "--"
  )

  addMiniLine(
      widget,
      "下班卡",
      data.hasOutRecord ? formatTime(data.latestOutTime) : "未打"
  )

}


// ==================== 中号组件，推荐使用 ====================

/**
 * 用系统倒计时和三格状态呈现今日考勤。
 *
 * @param widget 中号桌面组件
 * @param data 今日打卡摘要
 * @param contentWidth 去掉两侧外边距后的可用宽度
 * @author Kai
 * @date 2026/11/25 13:00
 */
async function renderMediumWidget(widget, data, contentWidth = mediumWidgetContentWidth()) {
    addCompactHeader(widget, "今日打卡", contentWidth)
    widget.addSpacer(4)
    if (!data.ok) {
        renderErrorBlock(widget, data)
        return
    }

    // 倒计时交给系统更新，达标后原位显示考勤状态。
    const meta = getStatusMeta(data)
    const live = showsLiveCountdown(data)
    const headline = widget.addStack()
    headline.centerAlignContent()
    headline.spacing = 8
    if (live) {
        const label = headline.addText("距可下班")
        label.font = Font.systemFont(12)
        label.textColor = widgetColor("#B8C6D8")
        addLiveCountdown(headline, data, Font.boldSystemFont(28), "#FFFFFF")
    } else {
        const status = headline.addText(meta.mainText)
        status.font = Font.boldSystemFont(23)
        status.textColor = widgetColor(meta.color)
        status.lineLimit = 1
        status.minimumScaleFactor = 0.7
    }

    if (data.hasClockIn) {
        addAttendanceElapsedLine(widget, data,
            missingCheckout(data) ? "漏卡 · 已工作" : data.hasOutRecord ? "实际工时" : "已工作",
            9, missingCheckout(data) ? "#FCA5A5" : "#B8C6D8")
        widget.addSpacer(3)
    }
    widget.addSpacer(5)
    addProgressBar(widget, data, contentWidth)

    // 当天短暂外出已在摘要里过滤，只有有效下班卡才能点亮下班格。
    widget.addSpacer()
    const row = widget.addStack()
    // 标题、进度条和三张卡片采用同一宽度，限制原生横排的弹性展开。
    row.size = new Size(contentWidth, 58)
    row.spacing = 6
    const width = Math.floor((contentWidth - 12) / 3)
    addInfoCell(row, "上班卡", data.hasClockIn ? formatTime(data.inTime) : "待打卡",
        data.hasClockIn ? "done" : "idle", width)
    addInfoCell(row, "可下班", data.hasClockIn ? formatTime(data.targetTime) : "—",
        live ? "active" : "idle", width)
    addInfoCell(row, "下班卡", data.hasOutRecord ? formatTime(data.latestOutTime) : "待打卡",
        data.hasOutRecord ? "done" : data.targetReached ? "warning" : "idle", contentWidth - 12 - width * 2)
}


/**
 * 按星期槽位隔离每天的快照，日期校验避免读取到上周记录
 *
 * @param dayOfWeek 星期序号
 * @return 本机钥匙串键名
 * @author Kai
 * @date 2026/11/24 16:12
 */
function weeklySnapshotKey(dayOfWeek) {
    return "attendance-weekly-snapshot-v1-" + dayOfWeek
}

/**
 * 定位仅保存在本机的逐日考勤快照
 *
 * @return 文件管理器与快照目录
 * @author Kai
 * @date 2026/11/24 16:31
 */
function attendanceHistoryStorage() {
    const files = FileManager.local()
    return { files, directory: files.joinPath(files.documentsDirectory(), "AttendanceHistoryV1") }
}

/**
 * 读取业务日期快照，兼容旧版星期槽位和单日缓存
 *
 * @param date 要读取的考勤日期
 * @return 对应日期的快照，缺失时为空
 * @author Kai
 * @date 2026/11/24 16:31
 */
function readHistorySnapshot(date) {
    const dateKey = formatDateKey(date)
    try {
        const { files, directory } = attendanceHistoryStorage()
        const path = files.joinPath(directory, dateKey + ".json")
        if (files.fileExists(path)) {
            const record = JSON.parse(files.readString(path))
            if (record.date === dateKey && record.owner === CONFIG.USERNAME) {
                return record
            }
        }
    } catch (e) {
        // 日文件暂不可读时，仍可使用旧版快照。
    }

    const weekly = readAttendanceRecord(weeklySnapshotKey(date.getDay()))
    const legacy = weekly && weekly.date === dateKey
        ? weekly : readAttendanceRecord(CONFIG.ATTENDANCE_CACHE_KEY)
    return legacy && legacy.date === dateKey ? legacy : null
}

/**
 * 按日期解读年度节假日表，缺少年度表时沿用单日缓存和星期规则
 *
 * @param date 考勤日期
 * @param holidays 按年份索引的节假日表
 * @return 日期类型、显示名称和是否应出勤
 * @author Kai
 * @date 2026/11/24 16:31
 */
function historyDayKind(date, holidays) {
    const dateKey = formatDateKey(date)
    const year = holidays[date.getFullYear()]
    const entry = year && year[dateKey.slice(5)]
    const cached = year ? null : readAttendanceRecord("china-workday-" + dateKey)

    if ((entry && entry.holiday === true) || (cached && cached.type === 2)) {
        return { kind: "holiday", label: (entry || cached).name || "节假日", workday: false }
    }
    if ((entry && entry.holiday === false) || (cached && cached.type === 3)) {
        return { kind: "makeup", label: "调休补班", workday: true }
    }

    const workday = cached && typeof cached.isWorkday === "boolean"
        ? cached.isWorkday : isNormalWeekday(date)
    return workday
        ? { kind: "work", label: "工作日", workday }
        : { kind: "weekend", label: "休息日", workday }
}

/**
 * 获取并缓存年度节假日表，沿用桌面端的年度接口
 *
 * @param year 日历年份
 * @param cached 本地年度表缓存
 * @return 按月日索引的节假日表，离线时可退回旧表
 * @author Kai
 * @date 2026/11/24 16:31
 */
async function loadHistoryHolidays(year, cached) {
    if (cached && Date.now() - cached.savedAt < CONFIG.HOLIDAY_CACHE_HOURS * 3600000) {
        return cached.holidays
    }

    let holidays = cached ? cached.holidays : null
    try {
        const request = new Request("https://timor.tech/api/holiday/year/" + year)
        request.timeoutInterval = 8
        const result = await request.loadJSON()
        if (result && result.code === 0 && result.holiday
            && typeof result.holiday === "object" && !Array.isArray(result.holiday)) {
            holidays = result.holiday
            Keychain.set("attendance-history-calendar-" + year, JSON.stringify({
                savedAt: Date.now(),
                holidays
            }))
        }
    } catch (e) {
        // 保留已缓存的日历，避免离线时节假日和补班标记消失。
    }
    return holidays
}

/**
 * 生成原生历史列表使用的某天考勤和状态
 *
 * @param date 日历格对应的日期
 * @param holidays 已加载的年度节假日表
 * @param checked 本次页面打开期间已查询的日期
 * @return 日期类型、打卡时间和工时状态
 * @author Kai
 * @date 2026/11/25 12:57
 */
function buildAttendanceHistoryDay(date, holidays, checked) {
    const key = formatDateKey(date)
    const today = key === formatDateKey(now)
    const dayKind = historyDayKind(date, holidays)
    // A confirmed current rest-day render must not turn a missing daily card into an anomaly.
    const { kind, label, workday } = today && checked.get(key)?.isRestDay && dayKind.workday
        ? { kind: "weekend", label: "休息日", workday: false } : dayKind
    const record = checked.get(key) || readHistorySnapshot(date)
    const clockIn = record && record.inTime ? new Date(record.inTime) : null
    const rawOut = record && (record.outSwipeTime || record.latestOutTime)
    const outSwipe = rawOut ? new Date(rawOut) : null
    const clockOut = resolveAttendanceCheckout(clockIn, outSwipe, today, record?.offClocked)
    let workedMs = clockIn && clockOut ? Math.max(0, clockOut - clockIn) : null

    const review = workday ? readAttendanceReview(key) : null
    const leaveHours = Math.max(0, Math.min(CONFIG.TARGET_HOURS, Number(review?.leaveHours) || 0))
    const baseRequiredMs = review?.decision === "team" ? 0 : Math.round((CONFIG.TARGET_HOURS - leaveHours) * 3600000)

    // 人工确认正常（团建、批准提前离场等）认可当天真实离场卡，
    // 不再受满 9 小时的限制。没有实际离场卡时仍然不计入统计。
    const validReviewedOut = outSwipe && Number.isFinite(outSwipe.getTime())
        && formatDateKey(outSwipe) === key && outSwipe <= now
        && (!clockIn || (Number.isFinite(clockIn.getTime()) && outSwipe >= clockIn))
    const reviewedOut = validReviewedOut && (normalAttendanceReview(review)
        || (leaveHours > 0 && clockIn && outSwipe - clockIn >= baseRequiredMs)) ? outSwipe : null
    const statisticalOut = reviewedOut || clockOut
    if (reviewedOut && clockIn) workedMs = reviewedOut - clockIn

    const flexible = calculateFlexibleAttendance(clockIn, statisticalOut, baseRequiredMs)
    const requiredMs = review?.decision === "team" ? 0
        : clockIn && flexible.expectedCheckoutTime
            ? Math.max(0, flexible.expectedCheckoutTime.getTime() - clockIn.getTime())
            : baseRequiredMs
    const lateMinutes = normalAttendanceReview(review) ? 0 : flexible.lateMinutes
    const earlyMinutes = normalAttendanceReview(review) ? 0 : flexible.earlyMinutes
    const workDeficitMinutes = normalAttendanceReview(review) ? 0 : flexible.workDeficitMinutes

    let status = label
    let state = "neutral"
    if (workday) {
        if (!record) {
            status = checked.has(key) ? "查询失败 · 待核对" : "等待补查"
            state = checked.has(key) ? "warning" : "neutral"
        } else if (!clockIn) {
            status = today ? "待打上班卡" : "上班卡待核对"
            state = today ? "neutral" : "warning"
        } else if (!statisticalOut) {
            status = today ? "进行中" : "下班卡待核对"
            if (lateMinutes > 0) status = "迟到 " + formatRemainText(lateMinutes) + " · " + status
            state = today && lateMinutes === 0 ? "active" : "warning"
        } else {
            const issues = []
            if (lateMinutes > 0) issues.push("迟到 " + formatRemainText(lateMinutes))
            if (earlyMinutes > 0) issues.push("早退 " + formatRemainText(earlyMinutes))
            else if (workDeficitMinutes > 0) issues.push("工时不足 " + formatRemainText(workDeficitMinutes))
            status = issues.length ? issues.join(" · ") : "正常"
            state = issues.length ? "warning" : "normal"
        }
    }

    const originalStatus = status
    if (review?.decision === "abnormal") {
        status = "已确认异常"
        state = "warning"
    } else if (normalAttendanceReview(review)) {
        status = review.decision === "team" ? "团建 · 正常" : leaveHours > 0 ? "请假已核实 · 正常" : "已确认正常"
        state = "normal"
    } else if (leaveHours > 0 && (requiredMs === 0 || (workedMs !== null && workedMs >= requiredMs))) {
        const issue = [lateMinutes > 0 ? "迟到 " + formatRemainText(lateMinutes) : "",
            earlyMinutes > 0 ? "早退 " + formatRemainText(earlyMinutes) : ""].filter(Boolean)
        status = "请假后达标" + (issue.length ? " · " + issue.join(" · ") : "")
        state = issue.length ? "warning" : "normal"
    } else if (leaveHours > 0 && workedMs !== null) {
        status = "扣除请假仍差 " + formatRemainText(Math.ceil((requiredMs - workedMs) / 60000))
        if (lateMinutes > 0) status += " · 迟到 " + formatRemainText(lateMinutes)
        if (earlyMinutes > 0) status += " · 早退 " + formatRemainText(earlyMinutes)
        state = "warning"
    }

    const locallyConfirmed = confirmedMissedCheckout(key)
    const corrected = !!(clockIn && statisticalOut && flexible.expectedCheckoutTime
        && statisticalOut.getTime() >= flexible.expectedCheckoutTime.getTime())
    const checkoutMissing = !!(workday && !normalAttendanceReview(review) && review?.decision !== "abnormal"
        && clockIn && requiredMs > 0
        && ((!clockOut && workedMs === null) || (locallyConfirmed && !corrected))
        && (!today || Date.now() >= clockIn.getTime() + requiredMs))
    const missedConfirmed = checkoutMissing && locallyConfirmed
    if (checkoutMissing && (today || missedConfirmed)) {
        status = (missedConfirmed ? "已确认漏卡" : "未打下班卡")
            + (lateMinutes > 0 ? " · 迟到 " + formatRemainText(lateMinutes) : "")
        state = "warning"
    }
    return {
        key, kind, label, workday, status, state, workedMs, checkoutMissing, missedConfirmed,
        lateMinutes, earlyMinutes, workDeficitMinutes,
        expectedCheckoutAt: flexible.expectedCheckoutTime,
        clockInAt: clockIn,
        clockOutAt: statisticalOut,
        originalStatus, review, leaveHours, requiredMs,
        outSwipe: outSwipe ? formatTime(outSwipe) : "—",
        weekday: (date.getDay() + 6) % 7,
        clockIn: clockIn ? formatTime(clockIn) : "—",
        clockOut: statisticalOut ? formatTime(statisticalOut) : "—",
        worked: workedMs === null ? "—" : formatShortDuration(workedMs)
    }
}

/**
 * 容错读取钥匙串内的考勤或节假日缓存
 *
 * @param key 钥匙串缓存键
 * @return 缓存对象，缺失或损坏时为空
 * @author Kai
 * @date 2026/11/24 16:31
 */
function readAttendanceRecord(key) {
    try {
        return JSON.parse(readKeychainValue(key) || "null")
    } catch (e) {
        return null
    }
}

/**
 * 读取当前账号对指定日期的本机核查记录。
 *
 * @param key 考勤日期，格式为 yyyy-MM-dd
 * @return 含请假时长与核查结果的记录，未核查时为空
 * @author Kai
 * @date 2026/11/25 11:47
 */
function readAttendanceReview(key) {
    return readAttendanceRecord("attendance-review-v1:" + CONFIG.USERNAME + ":" + key)
}
function normalAttendanceReview(review) {
    return !!review && review.decision !== "abnormal" && (review.decision === "team" || review.decision === "normal" || review.confirmed === true)
}
function todayNormalReview() {
    const review = CONFIG.USERNAME ? readAttendanceReview(formatDateKey(new Date())) : null
    return normalAttendanceReview(review) ? review : null
}
function normalReviewLabel(review) {
    return review?.decision === "team" ? "团建 · 正常" : "已确认正常"
}
async function clearReviewedAttendanceWarnings() {
    clearCheckoutSnooze()
    await cancelCheckoutEscalation()
    try { await Notification.removePending(["attendance-helper-checkout-due","attendance-helper-upcoming-work"]) } catch (_) {}
}

/**
 * 将月份参数归一为该月第一天。
 *
 * @param value yyyy-MM 格式的月份参数
 * @return 本地月份起始时间，空值或非法值回到本月
 * @author Kai
 * @date 2026/11/25 11:47
 */
function attendanceMonth(value) {
    const match = /^(\d{4})-(0[1-9]|1[0-2])$/.exec(String(value || ""))
    return match && Number(match[1]) >= 2000
        ? new Date(Number(match[1]), Number(match[2]) - 1, 1)
        : new Date(now.getFullYear(), now.getMonth(), 1)
}

/**
 * 将月内日期按周一至周日对齐。
 *
 * @param month 该月第一天
 * @return 按周排列的日期格，月外的格为空
 * @author Kai
 * @date 2026/11/25 11:47
 */
function attendanceMonthWeeks(month) {
    const year = month.getFullYear()
    const index = month.getMonth()
    const count = new Date(year, index + 1, 0).getDate()
    const offset = (month.getDay() + 6) % 7
    const weeks = []
    for (let start = 1 - offset; start <= count; start += 7) {
        weeks.push(Array.from({ length: 7 }, (_, slot) => {
            const day = start + slot
            return day >= 1 && day <= count ? new Date(year, index, day) : null
        }))
    }
    return weeks
}

/** 统一管理中心：WebView 只负责展示，所有请求、配置和核查保留在 Scriptable。 */
// Month analytics are read-only. Unsettled or missing cards are never treated as zero work.
function computeAttendanceTrends(weeks,todayKey) {
    const validDate = value => value instanceof Date && Number.isFinite(value.getTime())
    const clockMinutes = value => value.getHours()*60+value.getMinutes()+value.getSeconds()/60
    return weeks.flat().filter(d=>d && d.key<=todayKey).map(d=>{
        const workday=!!d.workday
        const hasIn=workday && validDate(d.clockInAt)
        const hasOut=workday && validDate(d.clockOutAt)
        const validPair=hasIn && hasOut && d.clockOutAt>=d.clockInAt &&
            Number.isFinite(d.workedMs) && d.workedMs>=0
        return {key:d.key,workday,state:d.uiState||"pending",status:String(d.status||""),
            inMinutes:hasIn?clockMinutes(d.clockInAt):null,
            outMinutes:hasOut?clockMinutes(d.clockOutAt):null,
            workedMinutes:validPair?d.workedMs/60000:null,
            leaveMinutes:workday&&d.review?.decision!=="team"&&Number.isFinite(d.leaveHours)&&d.leaveHours>0?d.leaveHours*60:null,
            requiredMinutes:workday&&Number.isFinite(d.requiredMs)&&d.requiredMs>=0?d.requiredMs/60000:null}
    })
}

async function presentAttendanceHistory(initialMonth) {
    let view = new WebView()
    const todayKey = formatDateKey(now)
    const current = attendanceMonth()
    let month = attendanceMonth(initialMonth)
    if (month > current) month = current
    const checked = new Map()
    const holidays = {}
    let open = true, busy = false, syncText = "本机缓存 · 可手动补查"
    let nextForegroundCheck = 0, nextCacheDraw = 0, midnightNotified = false, scheduledTarget = ""
    const monthKey = () => formatDateKey(month).slice(0, 7)
    const currentMonth = formatDateKey(current).slice(0, 7)
    const configured = () => !!(CONFIG.USERNAME && CONFIG.PASSWORD && CONFIG.DEVICE_ID)
    const canSync = () => configured() || !!readStoredToken()
    function ensureYear(year) {
        if (!(year in holidays)) holidays[year] = readAttendanceRecord("attendance-history-calendar-" + year)?.holidays || null
    }
    function dayModel(date) {
        const key = formatDateKey(date)
        // 今日以最新持久化快照为准，避免另一个检查脚本已同步、管理页仍读旧内存。
        if(key === todayKey) { const cached = readHistorySnapshot(date), local = checked.get(key); if(cached && (!local || String(cached.savedAt||"") >= String(local.snapshotUpdatedAt||""))) checked.delete(key) }
        if (key > todayKey) return { key, uiState: "future", status: "未到该日期" }
        ensureYear(date.getFullYear())
        const day = buildAttendanceHistoryDay(date, holidays, checked)
        const decision = day.review?.decision || (day.review?.confirmed ? "normal" : "auto")
        const uiState = !day.workday ? "rest" : decision === "abnormal" ? "abnormal" :
            day.state === "normal" ? "normal" : day.state === "active" ? "active" :
            /等待补查|查询失败/.test(day.originalStatus) ? "pending" : day.state === "warning" ? "warning" : "pending"
        return { ...day, uiState, decision, reviewed: !!day.review }
    }
    function model() {
        const weeks = attendanceMonthWeeks(month).map(week => week.map(date => date ? dayModel(date) : null))
        const days = [].concat(...weeks).filter(day => day && day.workday)
        const mean = values => values.length ? values.reduce((a,b) => a+b,0)/values.length : null
        const avgClock = field => {
            const val = mean(days.map(d => d[field]).filter(d => d && Number.isFinite(d.getTime())).map(d => d.getHours()*60+d.getMinutes()))
            if (val === null) return "—"
            const m = Math.round(val)%1440
            return String(Math.floor(m/60)).padStart(2,"0")+":"+String(m%60).padStart(2,"0")
        }
        const avg = mean(days.map(d=>d.workedMs).filter(Number.isFinite))
        const lateCount = days.filter(d => d.lateMinutes > 0).length
        const earlyCount = days.filter(d => d.earlyMinutes > 0).length
        const td = dayModel(now)
        const target = td.expectedCheckoutAt || (td.clockInAt ? new Date(td.clockInAt.getTime()+td.requiredMs) : null)
        const elapsed = td.workedMs !== null ? td.workedMs : td.clockInAt ? Math.max(0,Date.now()-td.clockInAt.getTime()) : 0
        const remain = Math.max(0, td.requiredMs-elapsed)
        const headline = normalAttendanceReview(td.review) ? normalReviewLabel(td.review) : td.checkoutMissing ? (td.missedConfirmed ? "已确认漏卡" : "未打下班卡！") : !td.workday ? "休息日" : !td.clockInAt ? "等待上班卡" : remain > 0 ? formatShortDuration(elapsed) : "工时已达标"
        const subtitle = normalAttendanceReview(td.review) ? (td.review.decision === "team" ? "今天团建，无需上下班打卡" : "今日考勤已人工核实") : td.checkoutMissing ? (td.missedConfirmed ? "已无法返回，已使用一次漏卡机会" : "工时已达标，请立即打卡") : !td.workday ? td.label : !td.clockInAt ? "同步后查看最新工卡" : remain>0 ? "距应出勤时长还差 " + formatRemainText(Math.ceil(remain/60000)) : "今日应出勤工时已满足"
        const attendanceNote = attendanceStatusLabel({
            date: todayKey,
            lateMinutes: td.lateMinutes,
            earlyMinutes: td.earlyMinutes,
            workDeficitMinutes: td.workDeficitMinutes,
            hasOutRecord: !!td.clockOutAt
        })
        return { month:monthKey(), monthLabel:month.getFullYear()+" 年 "+(month.getMonth()+1)+" 月", currentMonth,
            todayKey, selected:monthKey()===currentMonth?todayKey:formatDateKey(month), canNext:month<current, canPrev:month.getFullYear()>2000||month.getMonth()>0,
            weeks, trends:computeAttendanceTrends(weeks,todayKey), average:{in:avgClock("clockInAt"),out:avgClock("clockOutAt"),worked:avg===null?"—":formatShortDuration(avg)},
            lateCount, earlyCount,
            today:{status:td.status,headline,subtitle,attendanceNote,lateMinutes:td.lateMinutes,earlyMinutes:td.earlyMinutes,teamBuilding:td.review?.decision==="team",workday:td.workday,checkText:syncText,warningResolved:checkoutShortcutOutput(readCheckoutWarningResolution(),"sync_warning").focusAction==="off",snoozed:checkoutSnoozed(),checkoutMissing:td.checkoutMissing,missedConfirmed:td.missedConfirmed,clockIn:td.clockIn,clockOut:td.clockOut,target:target?formatTime(target):"—",progress:normalAttendanceReview(td.review)?100:td.workday&&td.clockInAt?(td.requiredMs?Math.min(100,Math.round(elapsed/td.requiredMs*100)):100):0},
            preferences:readAttendancePreferences(),targetHours:CONFIG.TARGET_HOURS,accountConfigured:configured(),canSync:canSync(),
            accountLabel:CONFIG.USERNAME?String(CONFIG.USERNAME).replace(/.(?=.{4})/g,"•"):"未配置",accountUsername:CONFIG.USERNAME||"",busy,
            syncText:canSync()?syncText:"请先在考勤配置中添加账号" }
    }
    const serialize = value => JSON.stringify(value).replace(/</g,"\\u003c").replace(/\u2028/g,"\\u2028").replace(/\u2029/g,"\\u2029")
    async function evaluateAck(code, stage) {
        let lastError = null
        for (let attempt = 0; attempt < 5; attempt++) {
            try {
                const result = await view.evaluateJavaScript("(function(){" + code + ";return 'AH5:OK';})()", false)
                if (result === "AH5:OK") return
                lastError = new Error("WebView 返回值异常（" + typeof result + "）")
            } catch (error) {
                lastError = error
            }
            if (attempt < 4) await pause(160)
        }
        throw new Error(stage + "：" + managementErrorText(lastError || "页面通信失败"))
    }
    async function draw() {
        if (open) await evaluateAck("window.setAttendanceModel(" + serialize(model()) + ")", "刷新页面")
    }
    async function toast(message) {
        if (open) await evaluateAck("window.attendanceToast(" + serialize(String(message)) + ")", "显示消息")
    }
    function validDate(key) {
        if (!/^\d{4}-\d{2}-\d{2}$/.test(String(key)) || key>todayKey || key.slice(0,7)!==monthKey()) throw new Error("无效的核查日期")
        const [y,m,d]=key.split("-").map(Number), date=new Date(y,m-1,d)
        if(formatDateKey(date)!==key) throw new Error("无效的日期")
        return date
    }
    async function queryDate(date) {
        const key=formatDateKey(date)
        const result=await getAttendanceSummary(date)
        if(open) checked.set(key,result.ok?result:null)
        return result
    }
    async function checkFromManagement(kind = "auto") {
        const manual = kind !== "auto"
        const shouldSyncWarning = manual && ["check","refresh","leave"].includes(kind) && phoneWarningRequested()
        let releaseWarning = false
        if (!canSync() || !open || busy) {
            if(manual && !canSync()) await toast("请先配置账号")
            return
        }
        if (formatDateKey(new Date()) !== todayKey) {
            syncText="日期已变化，请关闭后重新打开管理页"
            if(manual) await toast(syncText)
            await draw()
            return
        }
        busy = true
        nextForegroundCheck = Date.now() + 60000
        try {
            if (todayNormalReview()) {
                // 确认正常不等于冻结工卡；继续同步真实离场时间，但不发考勤警告。
                const result = await queryDate(new Date())
                await clearReviewedAttendanceWarnings()
                syncText = normalReviewLabel(todayNormalReview()) + (result.ok ? " · 工卡已同步" : " · 工卡同步失败，保留本机记录")
                if(manual) await toast(syncText)
                return
            }
            if (!manual && !(await isChinaWorkday(new Date()))) return
            quietForegroundCheck = !manual
            if(manual) { syncText="正在检查今日打卡…"; await draw() }
            const data = await queryDate(new Date())
            syncText = attendanceCheckResultText(data) + " · " + formatTime(new Date())
            if (data.ok && open) {
                const target = data.targetTime ? String(data.targetTime.getTime()) : ""
                try {
                    if (kind === "leave" || kind === "check") await handleLeaveCompany(data, kind === "leave")
                    else if (kind === "schedule9" || (kind !== "near9" && target && target !== scheduledTarget && !data.hasOutRecord && !missingCheckout(data))) {
                        const result = await handleScheduleNineHours(data)
                        if(result?.ok && !result.isRestDay) scheduledTarget=target
                    } else await handleNearNineHours(data)
                } catch (error) { syncText += " · 通知失败：" + managementErrorText(error) }
            } else if (!data.ok && (kind==="leave" || kind==="check")) {
                try { await handleLeaveCompany(data) } catch (_) {}
            }
            releaseWarning = shouldSyncWarning && data.ok && data.hasOutRecord && data.targetReached
            if (manual) await toast(syncText)
        } catch (e) { syncText = "检查失败 · " + managementErrorText(e); if(manual) await toast(syncText) }
        finally { quietForegroundCheck=false; busy=false; nextForegroundCheck=Date.now()+60000; if(open) await draw() }
        if(releaseWarning && open) { try { if(!requestPhoneWarningRelease()) await toast("请确认当日打卡记录") } catch (_) { await toast("打卡已确认，请从控制中心关闭考勤警告") } }
    }
    async function syncMonth() {
        if(!canSync()) throw new Error("请先配置账号")
        busy=true
        syncText="正在读取节假日…"
        await draw()
        let success=0, failed=0, failure=""
        try {
            const year=month.getFullYear()
            holidays[year]=await loadHistoryHolidays(year,readAttendanceRecord("attendance-history-calendar-"+year))
            const dates=[].concat(...attendanceMonthWeeks(month)).filter(d=>d&&formatDateKey(d)<=todayKey&&historyDayKind(d,holidays).workday&&(!readHistorySnapshot(d)||formatDateKey(d)===todayKey))
            for(let i=0;i<dates.length&&open;i++) {
                syncText="正在同步 "+(i+1)+" / "+dates.length+" · "+formatDateKey(dates[i]).slice(5)
                await draw()
                const r=await queryDate(dates[i])
                if(r.ok) success++; else {failed++; failure=r.error||"请求失败"; break}
            }
            syncText=failed?"已同步 "+success+" 天 · 中断："+failure:dates.length?"本次同步 "+success+" 天 · 已完成":"本月缓存已齐全"
        } finally {busy=false;await draw()}
    }
    // 只将无账号/考勤数据的静态页面写入本地临时目录。
    // 使用 loadFile 避开部分设备 loadHTML 回传整个 DOM 的问题。
    const html = attendanceManagementHTML()
    const fm = FileManager.local()
    const path = fm.joinPath(fm.temporaryDirectory(), "AttendanceHelper-ui-" + Date.now() + ".html")
    let stage = "写入页面模板", closed = null, failure = null
    const pause = ms => new Promise(resolve => Timer.schedule(ms, false, resolve))
    async function ready() {
        const result = await view.evaluateJavaScript("(function(){return document.readyState!=='loading' && window.__attendanceReady===true && typeof window.setAttendanceModel==='function' && typeof window.takeAttendanceAction==='function' && !!document.getElementById('boot-status') ? 'AH5:READY' : 'AH5:NOT_READY';})()", false)
        return result === "AH5:READY"
    }
    async function loadPage(useFile) {
        let loadError = null
        try {
            if (useFile) await view.loadFile(path)
            else await view.loadHTML(html, "https://attendance-helper.invalid/")
        } catch (e) { loadError = e }
        // WebView 首次启动、预览和设备负载会影响脚本注入时序。
        // 最多等待 6 秒，以页面主动上报 READY 为准，不用短暂延迟猜测加载完成。
        for (let i=0;i<40;i++) {
            try {
                if (await ready()) {
                    await pause(120)
                    if (await ready()) return
                }
            } catch (_) {}
            await pause(150)
        }
        throw new Error(managementErrorText(loadError || "页面脚本未初始化"))
    }
    try {
        // 无论从 Scriptable 直接运行还是由桌面小组件 URL Scheme 唤起，
        // 都统一先呈现 WebView，再加载页面和注入数据，避免隐藏状态下初始化后白屏。
        stage = "打开管理窗口"
        closed = Promise.resolve(view.present(true)).then(() => { open=false }, e => { failure=e;open=false })
        await pause(500)
        if (!open) return

        fm.writeString(path, html)
        stage = "加载本地 HTML"
        try { await loadPage(true) }
        catch (_) {
            stage = "加载 HTML 备用方式"
            await loadPage(false)
        }
        stage = "初始化数据"
        await draw()
        // 页面已可见后统一触发首屏重绘。
        await pause(160)
        await evaluateAck("window.dispatchEvent(new Event('resize'));var main=document.querySelector('main.wrap');if(main){main.style.webkitTransform='translateZ(0)';setTimeout(function(){main.style.webkitTransform='';window.dispatchEvent(new Event('resize'))},120)}", "页面首屏重绘")
        stage = "操作桥接"
        while (open) {
            // 不使用 completion、浏览器异步回调或 Promise.race；一次读取一个动作。
            let event = null
            let bridgeError = null
            for (let attempt = 0; attempt < 5; attempt++) {
                try {
                    event = await view.evaluateJavaScript("window.takeAttendanceAction()", false)
                    if (typeof event === "string" && event.startsWith("AH5:")) break
                    bridgeError = new Error("桥接返回值异常（" + typeof event + "）")
                } catch (error) {
                    bridgeError = error
                }
                if (attempt < 4) await pause(140)
            }
            if (!open) break
            if (typeof event !== "string" || !event.startsWith("AH5:")) {
                throw new Error("操作桥接暂不可用：" + managementErrorText(bridgeError || "请重新打开页面"))
            }
            const {action,data={}} = JSON.parse(event.slice(4))
            if (action === "idle") {
                const stamp = Date.now()
                if (formatDateKey(new Date()) !== todayKey) {
                    if(!midnightNotified){midnightNotified=true;syncText="日期已变化，请关闭后重新打开管理页";await draw()}
                } else if (canSync() && !busy && stamp >= nextForegroundCheck) {
                    await checkFromManagement("auto")
                } else if (stamp >= nextCacheDraw) {
                    nextCacheDraw = stamp + 15000; now = new Date(); await draw()
                }
                await pause(300); continue
            }
            try {
                if(action==="month") {
                    const offset=Number(data.offset)
                    if(![-1,0,1].includes(offset)) continue
                    const next=offset===0?current:new Date(month.getFullYear(),month.getMonth()+offset,1)
                    if(next<=current&&next.getFullYear()>=2000) {month=next;syncText="本机缓存 · 可手动补查"}
                } else if(action==="confirmMissed") {
                    const day = dayModel(now)
                    if(!CONFIG.USERNAME || !day.checkoutMissing) throw new Error("当前没有待处理的漏卡")
                    if(data.key !== todayKey || typeof data.confirmed !== "boolean") throw new Error("漏卡确认已过期，请重新操作")
                    const key = missedCheckoutKey(todayKey)
                    if(data.confirmed) { Keychain.set(key,"1"); clearCheckoutSnooze(); await cancelCheckoutEscalation(); try{await Notification.removePending(["attendance-helper-checkout-due","attendance-helper-upcoming-work"])}catch(_){} } else if(Keychain.contains(key)) Keychain.remove(key)
                    await toast(data.confirmed ? "漏卡已记录 · 如手机警告未解除，请手动关闭专注模式" : "已撤销漏卡确认")
                    if(data.confirmed) { await draw(); try { requestPhoneWarningRelease() } catch (_) { await toast("漏卡已记录，请从控制中心关闭考勤警告") } }
                } else if(action==="phoneWarning") {
                    if(checkoutShortcutOutput(readCheckoutWarningResolution(),"sync_warning").focusAction!=="off") throw new Error("请先确认有效下班卡或漏卡")
                    try { requestPhoneWarningRelease() } catch (_) { await toast("请从控制中心关闭考勤警告") }
                } else if(action==="snoozeCheckout") {
                    const result=await handleCheckoutDecision("snooze"); await toast(checkoutShortcutOutput(result,"snooze").message)
                } else if(action==="checkToday") await checkFromManagement("check")
                else if(action==="sync") await syncMonth()
                else if(action==="refreshToday"||action==="refreshDay") {
                    if(!canSync()) throw new Error("请先配置账号")
                    if(action==="refreshToday") { await checkFromManagement("refresh"); continue }
                    const date=validDate(data.key)
                    busy=true;syncText="正在查询 "+formatDateKey(date);await draw()
                    try {const r=await queryDate(date);syncText=r.ok?"已更新 "+formatDateKey(date):"查询失败："+r.error;await toast(syncText)} finally {busy=false}
                } else if(action==="settings") {
                    if(!["navy","teal","slate"].includes(data.theme)||![0,5,15,30,45,60].includes(data.remindMinutes)
                        || !WIDGET_STYLE_IDS.includes(data.widgetStyleSmall)
                        || !WIDGET_STYLE_IDS.includes(data.widgetStyleMedium)
                        || !WIDGET_STYLE_IDS.includes(data.widgetStyleLarge)
                        || !["transparentSmall","transparentMedium","transparentLarge"].every(key => typeof data[key] === "boolean")) throw new Error("无效的配置")
                    const prev=readAttendancePreferences()
                    const styleChanged = prev.widgetStyleSmall !== data.widgetStyleSmall
                        || prev.widgetStyleMedium !== data.widgetStyleMedium
                        || prev.widgetStyleLarge !== data.widgetStyleLarge
                        || prev.transparentSmall !== data.transparentSmall
                        || prev.transparentMedium !== data.transparentMedium
                        || prev.transparentLarge !== data.transparentLarge
                    await saveAttendancePreferences({
                        ...prev, theme:data.theme, remindMinutes:data.remindMinutes,
                        widgetStyleSmall:data.widgetStyleSmall,
                        widgetStyleMedium:data.widgetStyleMedium,
                        widgetStyleLarge:data.widgetStyleLarge,
                        transparentSmall:data.transparentSmall,
                        transparentMedium:data.transparentMedium,
                        transparentLarge:data.transparentLarge
                    },prev)
                    await toast("配置已保存" + (styleChanged ? " · 正在预览所选尺寸" : " · 桌面组件下次刷新生效"))
                    if (styleChanged && ["small","medium","large"].includes(data.previewFamily)
                        && WIDGET_STYLE_IDS.includes(data.previewStyle)) {
                        await runWidgetUpdate({presentPreview:true,family:data.previewFamily,style:data.previewStyle})
                    }
                } else if(action==="teamToday") {
                    if (!CONFIG.USERNAME || data.key !== todayKey || formatDateKey(new Date()) !== todayKey || !dayModel(now).workday) throw new Error("当前日期无法确认团建")
                    const key="attendance-review-v1:"+CONFIG.USERNAME+":"+todayKey
                    if (data.confirmed === true) {
                        Keychain.set(key,JSON.stringify({leaveHours:0,confirmed:true,decision:"team",reviewedAt:new Date().toISOString()}))
                        await clearReviewedAttendanceWarnings()
                        await toast("今日团建 · 已确认正常")
                        await draw()
                        if(phoneWarningRequested()) { try { requestPhoneWarningRelease() } catch (_) {} }
                    } else if(data.confirmed === false && readAttendanceReview(todayKey)?.decision==="team") {
                        Keychain.remove(key); scheduledTarget=""; nextForegroundCheck=0
                        await toast("已撤销团建确认 · 恢复原判")
                    }
                } else if(action==="review"||action==="resetReview") {
                    const day=dayModel(validDate(data.key))
                    if(!CONFIG.USERNAME) throw new Error("请先配置账号，再进行核查")
                    if(!day.workday) throw new Error("休息日无需核查")
                    const key="attendance-review-v1:"+CONFIG.USERNAME+":"+day.key
                    if(action==="resetReview") {if(Keychain.contains(key))Keychain.remove(key);if(day.key===todayKey){scheduledTarget="";nextForegroundCheck=0}await toast("已恢复系统原判")}
                    else {
                        const h=Number(data.leaveHours), decision=data.decision
                        if(!Number.isFinite(h)||h<0||h>CONFIG.TARGET_HOURS||!["auto","normal","abnormal","team"].includes(decision))throw new Error("请检查请假时长及核查结果")
                        if(decision==="auto"&&!h) {if(Keychain.contains(key))Keychain.remove(key)}
                        else Keychain.set(key,JSON.stringify({leaveHours:decision==="team"?0:h,confirmed:decision==="normal"||decision==="team",decision,reviewedAt:new Date().toISOString()}))
                        if(day.key===todayKey && normalAttendanceReview(readAttendanceReview(todayKey))) { await clearReviewedAttendanceWarnings(); if(phoneWarningRequested()) { try { requestPhoneWarningRelease() } catch (_) {} } }
                        await toast("本机核查已保存")
                    }
                } else if(action==="previewWidget") {
                    const family=["small","medium","large"].includes(data.family)?data.family:"medium"
                    const style=WIDGET_STYLE_IDS.includes(data.style)?data.style:widgetStyleForFamily(family)
                    await runWidgetUpdate({presentPreview:true,family,style,transparent:typeof data.transparent === "boolean" ? data.transparent : undefined})
                } else if(action==="account") {
                    const username=String(data.username||"").trim(), password=String(data.password||"")||(username===CONFIG.USERNAME?CONFIG.PASSWORD:"")
                    const changed=username!==CONFIG.USERNAME||password!==CONFIG.PASSWORD
                    saveAccountToKeychain({username,password})
                    if(changed) { checked.clear(); scheduledTarget=""; nextForegroundCheck=0 }
                    syncText="账户已保存 · 请同步考勤";await toast("账户已保存")
                } else if(action==="tool") {
                    switch(data.name) {
                        case "previewMedium": await runWidgetUpdate({presentPreview:true});break
                        case "previewLarge": await runWidgetUpdate({presentPreview:true,family:"large"});break
                        case "previewSmall": await runWidgetUpdate({presentPreview:true,family:"small"});break
                        case "check":case "leave":await checkFromManagement("leave");break
                        case "schedule9":await checkFromManagement("schedule9");break
                        case "near9":await checkFromManagement("near9");break
                        case "debug":await handleDebug();break
                        case "update":await presentMaintenanceUpdate();break
                        case "rollback":await presentMaintenanceRollback();break
                    }
                }
            } catch(e) {busy=false;await toast(e.message||e)}
            await draw()
        }
    } catch (e) {
        if (!closed || open) failure = e
        if (closed && open) {
            try { await evaluateAck("window.attendanceBootError(" + serialize(stage + "：" + managementErrorText(e)) + ")", "显示错误") } catch (_) {}
            // 等待用户关闭 WebView，避免在已展示的页面上叠加原生表格。
        }
    } finally {
        if (closed) await closed
        open = false
        try { if (fm.fileExists(path)) fm.remove(path) } catch (_) {}
    }
    if (failure) throw new Error(stage + "：" + managementErrorText(failure))
}

// 不在 Alert、日志中输出包含账号、设备编号、打卡记录的整页 HTML。
function managementErrorText(error) {
    const text = String(error && error.message || error || "未知错误")
    if (/<(?:!doctype|html|head|body|script)\b/i.test(text)) return "WebView 返回了 HTML 文档，而非预期的结果"
    let safe=text
    for (const value of [CONFIG.USERNAME,CONFIG.PASSWORD,CONFIG.DEVICE_ID,readStoredToken()]) {
        if(value) safe=safe.split(String(value)).join("[已隐藏]")
    }
    return safe.slice(0,300)
}


function attendanceManagementHTML() {
    return "<!doctype html><html lang=\"zh-CN\"><head><meta charset=\"utf-8\"><meta name=\"viewport\" content=\"width=device-width, initial-scale=1, maximum-scale=1, user-scalable=no, viewport-fit=cover\"><title>考勤管理</title><style>\n:root{color-scheme:light dark;--bg:#f5f6f8;--card:#fff;--ink:#172033;--muted:#687487;--line:#e8ebf0;--soft:#f0f3f7;--accent:#315fbd;--accent-bg:#eaf1ff;--good:#087b5b;--good-bg:#e5f5ed;--bad:#b34534;--bad-bg:#fff0ec;--warn:#97600d;--warn-bg:#fff5dd;--radius:20px}*{box-sizing:border-box}html,body{margin:0;min-height:100%;font-family:-apple-system,BlinkMacSystemFont,'PingFang SC',sans-serif;background:var(--bg);color:var(--ink);-webkit-tap-highlight-color:transparent}body[data-theme=teal]{--accent:#167e74;--accent-bg:#e3f5f1}body[data-theme=slate]{--accent:#5a637a;--accent-bg:#eef0f6}html,body,button,a{touch-action:manipulation}button,input,textarea{font:inherit}button{color:inherit;cursor:pointer;border:0;background:none}button:disabled{opacity:.35;cursor:default}button:focus-visible,input:focus-visible,textarea:focus-visible{outline:2px solid var(--accent);outline-offset:2px}button:active:not(:disabled){opacity:.82}.wrap{max-width:560px;margin:auto;padding:64px 16px 32px;padding-top:max(64px,calc(env(safe-area-inset-top) + 20px));padding-bottom:max(32px,env(safe-area-inset-bottom))}.top{display:flex;align-items:center;justify-content:space-between;margin:0 0 20px}.eyebrow{font-size:11px;letter-spacing:1.5px;font-weight:700;color:var(--muted);margin-bottom:5px}h1,h2,h3,p{margin:0}h1{font-size:30px;letter-spacing:-1.2px;font-weight:750}h2{font-size:18px;letter-spacing:-.3px}h3{font-size:15px}.icon-btn{width:44px;height:44px;display:grid;place-items:center;border:1px solid var(--line);background:var(--card);border-radius:15px;flex:none}.icon-btn svg{width:21px;height:21px;stroke:currentColor;fill:none;stroke-width:1.7;stroke-linecap:round;stroke-linejoin:round}.tools{display:flex;gap:8px}.card{background:var(--card);border:1px solid var(--line);border-radius:var(--radius);padding:16px;margin-bottom:12px;box-shadow:0 3px 12px #17203304}.hero{background:#17283f;color:#fff;border:none;padding:19px;position:relative;overflow:hidden}.hero::after{content:'';position:absolute;width:180px;height:180px;border:1px solid #ffffff15;border-radius:50%;right:-64px;top:-90px;box-shadow:0 0 0 24px #ffffff09,0 0 0 48px #ffffff06;pointer-events:none}.hero-top,.section-head,.month-head,.detail-top,.modal-head{display:flex;align-items:center;justify-content:space-between;gap:8px}.hero.checkout-warning{background:#782626}.hero.checkout-warning .pill{background:#b91c1c;color:#fff}.hero.checkout-warning .progress i{background:#fca5a5}.hero.checkout-warning small{color:#fff1f2}.hero small{color:#b8c8de;font-size:12px}.hero-main{font-size:32px;font-weight:750;letter-spacing:-1px;margin:9px 0 4px;font-variant-numeric:tabular-nums}.hero .pill{color:#dceaff;background:#ffffff1e}.progress{height:6px;border-radius:20px;background:#ffffff20;margin:16px 0;overflow:hidden}.progress i{height:100%;display:block;background:#9ac2ff;border-radius:20px}.hero-grid,.metric-grid,.detail-grid{display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:8px}.hero-grid>div{border-left:1px solid #ffffff23;padding-left:10px}.hero-grid>div:first-child{border:0;padding:0}.hero-grid b{display:block;font-size:18px;margin-top:5px;font-variant-numeric:tabular-nums}.section-head{margin:20px 2px 10px}.sub{font-size:12px;color:var(--muted);line-height:1.5}.metric-grid{gap:7px;margin-bottom:12px}.metric{background:var(--card);border:1px solid var(--line);border-radius:16px;padding:11px 5px;text-align:center;min-width:0}.metric b{display:block;font-size:25px;line-height:1.15;font-variant-numeric:tabular-nums}.metric small{display:block;font-size:11px;color:var(--muted);margin-top:4px}.metric[data-active=true]{border-color:var(--accent);box-shadow:inset 0 0 0 1px var(--accent)}.good-text{color:var(--good)}.bad-text{color:var(--bad)}.warn-text{color:var(--warn)}.month-head{margin-bottom:15px}.month-title{font-size:19px;font-weight:750;white-space:nowrap;letter-spacing:-.4px}.month-nav{display:flex;gap:5px;align-items:center}.month-nav button,.mini{padding:8px 10px;border-radius:10px;background:var(--soft);font-size:12px;font-weight:650;min-height:36px}.month-nav .arrow{font-size:21px;line-height:1;width:36px;padding:0}.week,.calendar{display:grid;grid-template-columns:repeat(7,minmax(0,1fr));gap:5px}.week{margin-bottom:7px}.week span{text-align:center;font-size:11px;color:var(--muted);font-weight:600;padding:4px 0}.day{min-width:0;min-height:49px;aspect-ratio:1 / 1.12;display:flex;flex-direction:column;align-items:center;justify-content:center;gap:5px;border:1px solid transparent;border-radius:12px;background:var(--soft);padding:3px 0;font-variant-numeric:tabular-nums;position:relative}.day b{font-size:16px;line-height:1.1}.day em{font-style:normal;font-size:9px;line-height:1;white-space:nowrap}.day.normal{background:var(--good-bg);color:var(--good)}.day.warning{background:var(--warn-bg);color:var(--warn)}.day.abnormal{background:var(--bad-bg);color:var(--bad)}.day.active{background:var(--accent-bg);color:var(--accent)}.day.pending{background:var(--soft);color:var(--muted);border:1px dashed var(--line)}.day.rest{background:transparent;color:var(--muted)}.day.future{background:transparent;color:var(--muted);opacity:.48}.day.selected{outline:2px solid var(--accent);outline-offset:-2px}.day.today:after{content:'';position:absolute;right:5px;top:5px;width:5px;height:5px;background:var(--accent);border-radius:50%}.legend{display:flex;flex-wrap:wrap;gap:10px 13px;margin-top:14px;padding-top:12px;border-top:1px solid var(--line);font-size:11px;color:var(--muted)}.legend span{display:flex;align-items:center;gap:4px}.dot{width:8px;height:8px;border-radius:3px;background:var(--soft);border:1px solid var(--line)}.dot.normal{background:var(--good)}.dot.warning{background:var(--warn)}.dot.abnormal{background:var(--bad)}.dot.active{background:var(--accent)}.pill{display:inline-flex;align-items:center;padding:5px 9px;border-radius:9px;font-size:11px;font-weight:650;white-space:nowrap;background:var(--soft);color:var(--muted)}.pill.normal{background:var(--good-bg);color:var(--good)}.pill.warning{background:var(--warn-bg);color:var(--warn)}.pill.abnormal{background:var(--bad-bg);color:var(--bad)}.pill.active{background:var(--accent-bg);color:var(--accent)}.detail-grid{margin:13px 0;gap:6px}.detail-grid div{background:var(--soft);padding:11px 5px;border-radius:12px;text-align:center;min-width:0}.detail-grid small{display:block;color:var(--muted);font-size:11px;margin-bottom:6px}.detail-grid b{font-size:17px;white-space:nowrap;letter-spacing:-.4px;font-variant-numeric:tabular-nums}.line{display:flex;align-items:flex-start;justify-content:space-between;gap:12px;padding:9px 0;border-top:1px solid var(--line);font-size:13px}.line span:first-child{color:var(--muted);flex:none}.line span:last-child{text-align:right;overflow-wrap:anywhere}.primary,.secondary,.danger{width:100%;min-height:44px;border-radius:13px;padding:10px 13px;font-size:14px;font-weight:650;background:var(--accent);color:#fff}.secondary{background:var(--soft);color:var(--ink)}.danger{background:var(--bad-bg);color:var(--bad)}.actions{display:flex;gap:8px;margin-top:12px}.actions>*{flex:1}.review-list{padding:0 14px}.review-row{display:flex;align-items:center;gap:10px;width:100%;text-align:left;padding:12px 0;border-bottom:1px solid var(--line)}.review-row:last-child{border:0}.date-chip{background:var(--soft);border-radius:11px;min-width:45px;padding:8px 4px;text-align:center;font-size:12px;font-weight:700}.review-row .grow{flex:1;min-width:0}.review-row strong{font-size:13px;display:block;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}.review-row small{display:block;font-size:11px;color:var(--muted);margin-top:4px}.chevron{color:var(--muted);font-size:20px}.empty{padding:19px 8px;text-align:center;font-size:13px;color:var(--muted)}.sync{display:flex;align-items:center;justify-content:space-between;gap:10px;padding:0 3px;margin:0 0 10px}.sync span{font-size:12px;color:var(--muted);overflow-wrap:anywhere}html.modal-open{overflow:hidden;overscroll-behavior:none}body.modal-open{position:fixed;left:0;right:0;width:100%;overflow:hidden}.overlay{position:fixed;inset:0;z-index:10;background:#101b326e;display:flex;align-items:center;justify-content:center;overflow:hidden;overscroll-behavior:none;touch-action:pan-y;padding:max(60px,calc(env(safe-area-inset-top) + 12px)) 12px max(24px,env(safe-area-inset-bottom))}.overlay[hidden]{display:none!important}.modal{display:flex;flex-direction:column;max-width:440px;width:100%;min-height:0;max-height:100%;overflow:hidden;margin:0;background:var(--card);border-radius:24px;padding:0;box-shadow:0 16px 64px #0003}.modal-head{flex:0 0 auto;margin:0;padding:18px 20px 12px;background:var(--card);border-bottom:1px solid var(--line)}#modal-content{flex:0 1 auto;min-height:0;overflow-y:auto;overflow-x:hidden;-webkit-overflow-scrolling:touch;overscroll-behavior-y:contain;touch-action:pan-y;padding:16px 20px 20px}.close{width:34px;height:34px;border-radius:50%;background:var(--soft);font-size:21px;color:var(--muted);flex:none}.field-title{font-size:13px;font-weight:700;margin:16px 0 9px}.options{display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:7px}.style-tabs{display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:6px;margin:8px 0}.style-tab{min-height:36px;border-radius:11px;background:var(--soft);font-size:12px;font-weight:700}.style-tab.on{background:var(--accent-bg);color:var(--accent);box-shadow:inset 0 0 0 1px var(--accent)}.widget-style-grid{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:8px}.widget-style-card{min-width:0;text-align:left;border:1px solid var(--line);border-radius:14px;background:var(--card);padding:8px}.widget-style-card.on{border-color:var(--accent);box-shadow:inset 0 0 0 1px var(--accent);background:var(--accent-bg)}.widget-style-card strong{display:block;font-size:12px;margin-top:7px}.widget-style-card small{display:block;font-size:10px;color:var(--muted);margin-top:3px}.style-sample{height:55px;border-radius:9px;padding:8px;display:flex;flex-direction:column;justify-content:center;gap:5px;overflow:hidden}.style-sample b{font-size:18px;line-height:1}.style-sample span{font-size:8px;letter-spacing:.7px}.style-sample i{height:4px;border-radius:4px;display:block;background:#ffffff30;overflow:hidden}.style-sample i:after{content:'';display:block;width:52%;height:100%;background:currentColor;border-radius:4px}.style-sample.cyber{background:#071321;color:#54E6DC}.style-sample.fitness{background:#0C1017;color:#B9F36A;align-items:center;position:relative}.style-sample.fitness:before{content:'';width:35px;height:35px;border-radius:50%;border:4px solid #B9F36A;border-right-color:#FF8176;border-bottom-color:#63B9FF;position:absolute;right:10px;top:9px}.style-sample.minimal{background:#F2F2EC;color:#171A18}.style-sample.heatmap{background:#0C1724;color:#F3F7FB}.style-sample.heatmap i{height:8px;background:linear-gradient(90deg,#26715E 0 12%,#A16530 12% 24%,#26715E 24% 52%,#344A60 52% 64%,#26715E 64% 100%)}.style-preview{margin-top:9px}.option{background:var(--soft);border:1px solid transparent;border-radius:12px;min-height:40px;font-size:12px;font-weight:600;padding:8px 4px}.option.on{background:var(--accent-bg);border-color:var(--accent);color:var(--accent)}.swatch{display:block;width:24px;height:24px;border-radius:9px;margin:0 auto 5px}.form-control{width:100%;border:1px solid var(--line);background:var(--bg);color:var(--ink);border-radius:12px;padding:11px;font-size:16px;min-height:44px}.form-control+ .form-control{margin-top:8px}textarea.form-control{resize:vertical;min-height:76px}.muted-note{font-size:12px;color:var(--muted);line-height:1.6;margin-top:9px}.tool-row{width:100%;display:flex;justify-content:space-between;align-items:center;text-align:left;padding:13px 0;border-top:1px solid var(--line);font-size:14px}.tool-row span:last-child{color:var(--muted)}.toast{position:fixed;bottom:max(20px,env(safe-area-inset-bottom));left:50%;transform:translateX(-50%);background:#17283f;color:white;padding:12px 18px;border-radius:13px;z-index:20;font-size:13px;max-width:90%;width:max-content;box-shadow:0 5px 20px #0003}.toast[hidden]{display:none}.filter{display:flex;gap:5px;overflow:auto;margin-bottom:8px}.filter button{white-space:nowrap}.filter .on{background:var(--accent-bg);color:var(--accent)}@media(max-width:350px){.wrap{padding-left:10px;padding-right:10px}.card{padding:12px}.week,.calendar{gap:3px}.day{min-height:42px;border-radius:9px}.day em{font-size:8px}.month-title{font-size:17px}.month-nav{gap:3px}.month-nav button{padding:6px}.month-nav .arrow{width:31px}}@media(prefers-color-scheme:dark){:root{--bg:#11141b;--card:#1b202a;--ink:#e9edf4;--muted:#a1aec0;--line:#303745;--soft:#262e3a;--accent:#91b4ff;--accent-bg:#283b5b;--good:#75d7b3;--good-bg:#19382e;--bad:#ffad9e;--bad-bg:#452a2a;--warn:#f4c477;--warn-bg:#413525}.primary{color:#101a2a}body[data-theme=teal]{--accent:#77d8c6;--accent-bg:#20413d}body[data-theme=slate]{--accent:#bac5da;--accent-bg:#343e51}}\n#boot-status[hidden]{display:none!important}#boot-status{white-space:pre-wrap;overflow-wrap:anywhere;line-height:1.6}#boot-status[data-error]{color:var(--bad)}.boot-card{display:flex;align-items:center;gap:10px;min-height:52px;color:var(--muted)}.boot-dot{width:9px;height:9px;border-radius:50%;background:var(--accent);box-shadow:0 0 0 5px var(--accent-bg);flex:none}\n.trend-legend{display:grid;grid-template-columns:repeat(4,minmax(0,1fr));gap:5px;margin:10px 0}.trend-legend-item{min-width:0;background:var(--soft);border-radius:10px;padding:8px 4px;text-align:left;border:1px solid transparent}.trend-legend-item[aria-pressed=false]{opacity:.45}.trend-legend-item span{display:flex;align-items:center;gap:4px;white-space:nowrap;color:var(--muted);font-size:10px}.trend-legend-item i{width:13px;height:3px;background:var(--series);border-radius:2px}.trend-legend-item i.trend-legend-bar{height:10px;width:9px;opacity:.65}.trend-legend-item b{display:block;font-size:17px;letter-spacing:-.5px;font-variant-numeric:tabular-nums;color:var(--series);margin:5px 0 2px;white-space:nowrap}.trend-legend-item small{font-size:10px;color:var(--muted)}.trend-axis-labels{display:flex;justify-content:space-between;color:var(--muted);font-size:10px;margin:5px 0 0}.trend-duration-axis{fill:var(--warn)!important;font-size:9px!important}.trend-svg{display:block;width:100%;height:auto;overflow:visible}.trend-grid{stroke:var(--line);stroke-width:1}.trend-axis{fill:var(--muted);font-size:10px}.trend-selected{stroke:var(--muted);stroke-dasharray:3 3;stroke-width:1}.trend-path{fill:none;stroke-width:2;stroke-linejoin:round;stroke-linecap:round}.trend-actual{fill:var(--card);stroke-width:1.7}.trend-hit{fill:transparent;pointer-events:all;cursor:pointer}.trend-hit:focus{stroke:var(--accent);stroke-width:1;outline:none}.trend-summary{display:flex;align-items:center;justify-content:space-between;margin:8px 0;gap:8px}.trend-nav{display:flex;gap:4px}.trend-nav button{width:28px;height:28px;background:var(--soft);border-radius:8px;font-size:16px}.trend-detail{display:grid;grid-template-columns:repeat(4,minmax(0,1fr));gap:6px}.trend-detail>div{background:var(--soft);border-radius:10px;padding:9px 6px;text-align:center;min-width:0}.trend-detail small{display:block;font-size:10px;color:var(--muted)}.trend-detail b{display:block;margin-top:4px;font-size:14px;white-space:nowrap;font-variant-numeric:tabular-nums}.trend-note{font-size:11px;color:var(--muted);line-height:1.6;margin-top:9px}.trend-empty{text-align:center;color:var(--muted);padding:36px 0;font-size:13px}</style></head><body><main class=\"wrap\"><header class=\"top\"><div><div class=\"eyebrow\">考勤 · 管理工作台</div><h1>考勤管理</h1></div><div class=\"tools\"><button class=\"icon-btn\" id=\"refresh\" aria-label=\"同步考勤\"><svg viewBox=\"0 0 24 24\"><path d=\"M20 11a8 8 0 1 0-2.3 5.7M20 4v7h-7\"/></svg></button><button class=\"icon-btn\" id=\"settings\" aria-label=\"考勤配置\"><svg viewBox=\"0 0 24 24\"><path d=\"M4 7h16M4 17h16\"/><circle cx=\"9\" cy=\"7\" r=\"2.5\" fill=\"var(--card)\"/><circle cx=\"15\" cy=\"17\" r=\"2.5\" fill=\"var(--card)\"/></svg></button></div></header><div class=\"card boot-card\" id=\"boot-status\" role=\"status\"><span class=\"boot-dot\"></span><span id=\"boot-message\">正在加载考勤数据…</span></div><div id=\"hero\"></div><div class=\"section-head\"><h2>月度考勤</h2><span class=\"sub\" id=\"month-summary\"></span></div><div class=\"metric-grid\" id=\"metrics\"></div><div class=\"sync\"><span id=\"sync-status\" role=\"status\"></span><button class=\"mini\" id=\"sync\">补查本月</button></div><section class=\"card\"><div class=\"month-head\"><div class=\"month-title\" id=\"month-title\"></div><div class=\"month-nav\"><button class=\"arrow\" id=\"prev\" aria-label=\"上月\">‹</button><button id=\"current\">本月</button><button class=\"arrow\" id=\"next\" aria-label=\"下月\">›</button></div></div><div class=\"week\"><span>一</span><span>二</span><span>三</span><span>四</span><span>五</span><span>六</span><span>日</span></div><div class=\"calendar\" id=\"calendar\"></div><div class=\"legend\"><span><i class=\"dot normal\"></i>正常</span><span><i class=\"dot warning\"></i>待核查</span><span><i class=\"dot abnormal\"></i>确认异常</span><span><i class=\"dot active\"></i>进行中</span><span><i class=\"dot\"></i>待查 / 休息</span></div></section><div id=\"detail\"></div><section class=\"card\" id=\"averages\"></section><div class=\"section-head\"><h2>考勤核查</h2><span class=\"sub\">仅影响本机判定</span></div><div class=\"filter\" id=\"filters\"></div><section class=\"card review-list\" id=\"review-list\"></section><p class=\"muted-note\" style=\"text-align:center\">考勤助手 · 本机核查不修改企业原始工卡</p></main><div class=\"overlay\" id=\"overlay\" hidden><section class=\"modal\" role=\"dialog\" aria-modal=\"true\" aria-labelledby=\"modal-title\"><div class=\"modal-head\"><h2 id=\"modal-title\"></h2><button class=\"close\" id=\"close\" aria-label=\"关闭弹窗\">×</button></div><div id=\"modal-content\"></div></section></div><div class=\"toast\" id=\"toast\" role=\"status\" hidden></div><script>\nwindow.__attendanceReady=false;\nwindow.__attendanceRendered=false;\nwindow.attendanceBootError=function(message){var el=document.getElementById('boot-status');if(el){el.hidden=false;el.setAttribute('data-error','1');el.textContent='管理页面初始化失败：'+String(message)+'。请关闭后重新打开；也可在返回菜单后使用“原生考勤管理”。'}};\nwindow.addEventListener('error',function(e){window.attendanceBootError(e.message||'未知脚本错误')});\nwindow.addEventListener('unhandledrejection',function(e){window.attendanceBootError(e.reason&&e.reason.message||e.reason||'未知异步错误')});\nwindow.addEventListener('DOMContentLoaded',function(){window.__attendanceDomReady=true});\n</script><script>\n(function(){'use strict';var model=null,selected='',filter='todo',queue=[],modalType='',draft=null,toastTimer=null;var $=function(id){return document.getElementById(id)};var esc=function(v){return String(v==null?'':v).replace(/[&<>\"']/g,function(c){return {'&':'&amp;','<':'&lt;','>':'&gt;','\"':'&quot;',\"'\":'&#39;'}[c]})};var statusNames={normal:'正常',warning:'待核查',abnormal:'确认异常',active:'进行中',pending:'待查',rest:'休息',future:'未到'};var tags={normal:'正常',warning:'待核',abnormal:'异常',active:'进行',pending:'待查',rest:'休',future:''};function emit(action,data){queue.push({action:action,data:data||{}})}window.takeAttendanceAction=function(){return 'AH5:'+JSON.stringify(queue.length?queue.shift():{action:'idle'})};function toast(t){if(!t)return;$('toast').textContent=t;$('toast').hidden=false;clearTimeout(toastTimer);toastTimer=setTimeout(function(){$('toast').hidden=true},3600)}window.attendanceToast=toast;function pill(d){return '<span class=\"pill '+esc(d.uiState)+'\">'+esc(statusNames[d.uiState]||d.status)+'</span>'}function metric(n,l,f,c){return '<button class=\"metric\" data-filter=\"'+f+'\" data-active=\"'+(filter===f)+'\"><b class=\"'+c+'\">'+n+'</b><small>'+l+'</small></button>'}function stats(items){return items.map(function(x){return '<div><small>'+esc(x[0])+'</small><b>'+esc(x[1])+'</b></div>'}).join('')}function line(k,v){return '<div class=\"line\"><span>'+esc(k)+'</span><span>'+esc(v)+'</span></div>'}var trendMetrics={inMinutes:{label:'上班时间',short:'上班',color:'var(--accent)'},outMinutes:{label:'下班时间',short:'下班',color:'var(--good)'},workedMinutes:{label:'实际工时',short:'工时',color:'var(--warn)'},leaveMinutes:{label:'请假时长',short:'请假',color:'#9270D9'}};\nvar trendVisible={inMinutes:true,outMinutes:true,workedMinutes:true,leaveMinutes:true};\nfunction trendValue(v,metric){if(!Number.isFinite(v))return '—';var n=Math.max(0,Math.round(v));return (metric==='workedMinutes'||metric==='leaveMinutes')?Math.floor(n/60)+'h '+String(n%60).padStart(2,'0')+'m':String(Math.floor(n/60)).padStart(2,'0')+':'+String(n%60).padStart(2,'0')}\nfunction trendAxis(v,metric){return metric==='workedMinutes'?(v%60===0?(v/60)+'h':trendValue(v,metric)):trendValue(v,metric)}\nfunction trendBounds(values,step,cap){\n  if(!values.length)return {lo:0,hi:step*4};\n  var lo=Math.max(0,Math.floor(Math.min.apply(null,values)/step)*step),hi=Math.ceil(Math.max.apply(null,values)/step)*step;\n  if(hi===Math.max.apply(null,values))hi+=step;\n  if(hi-lo<step*3)hi=lo+step*3;\n  if(Number.isFinite(cap)&&hi>cap){hi=cap;lo=Math.max(0,Math.min(lo,hi-step*3))}\n  return {lo:lo,hi:hi};\n}\nfunction renderAttendanceTrends(rows){\n  var d=Array.isArray(rows)?rows:[],keys=Object.keys(trendMetrics),sel=d.find(function(x){return x.key===selected}),idx=d.findIndex(function(x){return x.key===selected});\n  var valuesBy={};keys.forEach(function(m){valuesBy[m]=d.map(function(x){return x[m]}).filter(Number.isFinite)});\n  var legend=keys.map(function(m){var meta=trendMetrics[m],values=valuesBy[m],avg=values.length?values.reduce(function(a,b){return a+b},0)/(m==='leaveMinutes'?1:values.length):null;return '<button class=\"trend-legend-item\" data-trend-metric=\"'+m+'\" aria-pressed=\"'+trendVisible[m]+'\" style=\"--series:'+meta.color+'\"><span><i class=\"'+((m==='workedMinutes'||m==='leaveMinutes')?'trend-legend-bar':'')+'\"></i>'+meta.label+'</span><b>'+esc(trendValue(avg,m))+'</b><small>'+(m==='leaveMinutes'?'合计 · ':'平均 · ')+values.length+(m==='leaveMinutes'?'天':'条')+'</small></button>'}).join('');\n  var clockValues=valuesBy.inMinutes.concat(valuesBy.outMinutes),durationValues=valuesBy.workedMinutes.slice();\n  d.forEach(function(x){var leave=Number.isFinite(x.leaveMinutes)?x.leaveMinutes:0,work=Number.isFinite(x.workedMinutes)?x.workedMinutes:0;durationValues.push(work+leave);if(Number.isFinite(x.requiredMinutes))durationValues.push(x.requiredMinutes+leave)});\n  var chart='';\n  if(keys.some(function(m){return trendVisible[m]&&valuesBy[m].length})){\n    var clock=clockValues.length?trendBounds(clockValues,clockValues.length&&Math.max.apply(null,clockValues)-Math.min.apply(null,clockValues)>720?240:120,1440):{lo:360,hi:1200};\n    var durationMax=Math.max.apply(null,[720].concat(durationValues));\n    var duration={lo:0,hi:Math.ceil(durationMax/240)*240};\n    var W=340,H=205,L=42,R=32,T=15,B=27,PW=W-L-R,PH=H-T-B;\n    var px=function(i){return L+(i+.5)*PW/Math.max(1,d.length)},py=function(v,m){var a=(m==='workedMinutes'||m==='leaveMinutes')?duration:clock;return T+PH*(a.hi-v)/Math.max(1,a.hi-a.lo)};\n    var grid='',labels='',hits='',paths='',markers='',targets='',bars='';\n    for(var q=0;q<=4;q++){var yy=T+PH*q/4,c=clock.hi-(clock.hi-clock.lo)*q/4,w=duration.hi-(duration.hi-duration.lo)*q/4;\n      grid+='<line class=\"trend-grid\" x1=\"'+L+'\" x2=\"'+(W-R)+'\" y1=\"'+yy+'\" y2=\"'+yy+'\"/><text class=\"trend-axis\" x=\"'+(L-5)+'\" y=\"'+(yy+3)+'\" text-anchor=\"end\">'+esc(trendAxis(c,'inMinutes'))+'</text><text class=\"trend-axis trend-duration-axis\" x=\"'+(W-R+5)+'\" y=\"'+(yy+3)+'\">'+esc(trendAxis(w,'workedMinutes'))+'</text>';\n    }\n    keys.forEach(function(m){if(!trendVisible[m]||m==='workedMinutes'||m==='leaveMinutes')return;var path='',drawing=false,color=trendMetrics[m].color;\n      d.forEach(function(x,i){var v=x[m],xx=px(i);if(Number.isFinite(v)){path+=(drawing?' L':' M')+xx.toFixed(2)+' '+py(v,m).toFixed(2);drawing=true;markers+='<circle class=\"trend-actual\" cx=\"'+xx+'\" cy=\"'+py(v,m)+'\" r=\"'+(i===idx?3.7:2.1)+'\" stroke=\"'+color+'\"/>'}else if(x.workday)drawing=false});\n      paths+='<path class=\"trend-path\" stroke=\"'+color+'\" d=\"'+path+'\"/>';\n    });\n    d.forEach(function(x,i){var xx=px(i),day=Number(x.key.slice(-2)),bw=Math.min(13,PW/Math.max(1,d.length)*.72);\n      if(trendVisible.workedMinutes&&Number.isFinite(x.workedMinutes)){var barY=py(x.workedMinutes,'workedMinutes'),barH=Math.max(0,T+PH-barY);bars+='<rect class=\"trend-duration-bar\" x=\"'+(xx-bw/2)+'\" y=\"'+barY+'\" width=\"'+bw+'\" height=\"'+barH+'\" rx=\"1.5\" fill=\"var(--warn)\" opacity=\"'+(i===idx?.70:.32)+'\"/>'}\n      if(trendVisible.leaveMinutes&&Number.isFinite(x.leaveMinutes)&&x.leaveMinutes>0){var base=trendVisible.workedMinutes&&Number.isFinite(x.workedMinutes)?x.workedMinutes:0,leaveY=py(base+x.leaveMinutes,'workedMinutes'),leaveH=Math.max(0,py(base,'workedMinutes')-leaveY);bars+='<rect class=\"trend-leave-bar\" x=\"'+(xx-bw/2)+'\" y=\"'+leaveY+'\" width=\"'+bw+'\" height=\"'+leaveH+'\" rx=\"1.5\" fill=\"'+trendMetrics.leaveMinutes.color+'\" opacity=\"'+(i===idx?.95:.78)+'\"/>'}\n      var targetMinutes=Number.isFinite(x.requiredMinutes)?x.requiredMinutes+(Number.isFinite(x.leaveMinutes)?x.leaveMinutes:0):0;\n      if((trendVisible.workedMinutes||trendVisible.leaveMinutes)&&targetMinutes>0){var yy=py(targetMinutes,'workedMinutes');targets+='<line x1=\"'+(xx-2.5)+'\" x2=\"'+(xx+2.5)+'\" y1=\"'+yy+'\" y2=\"'+yy+'\" stroke=\"var(--muted)\" stroke-width=\"1.2\" opacity=\".65\"/>'}\n      if(day===1||day%5===0||i===d.length-1)labels+='<text class=\"trend-axis\" x=\"'+xx+'\" y=\"'+(H-5)+'\" text-anchor=\"middle\">'+day+'</text>';\n      var title=x.key+' · 上班 '+trendValue(x.inMinutes,'inMinutes')+' · 下班 '+trendValue(x.outMinutes,'outMinutes')+' · 实际工时 '+trendValue(x.workedMinutes,'workedMinutes')+' · 请假 '+trendValue(x.leaveMinutes,'leaveMinutes');\n      hits+='<rect class=\"trend-hit\" data-day=\"'+esc(x.key)+'\" x=\"'+(L+i*PW/Math.max(1,d.length))+'\" y=\"'+T+'\" width=\"'+(PW/Math.max(1,d.length))+'\" height=\"'+(PH+B)+'\"><title>'+esc(title)+'</title></rect>';\n    });\n    var cursor=idx>=0?'<line class=\"trend-selected\" x1=\"'+px(idx)+'\" x2=\"'+px(idx)+'\" y1=\"'+T+'\" y2=\"'+(T+PH)+'\"/>':'';\n    chart='<div class=\"trend-axis-labels\"><span>打卡时间</span><span>工时</span></div><svg class=\"trend-svg\" viewBox=\"0 0 '+W+' '+H+'\" role=\"img\" aria-label=\"上下班时间折线及实际工时和请假时长堆叠柱状图\">' +grid+bars+targets+cursor+paths+markers+labels+hits+'</svg>';\n  }else chart='<div class=\"trend-empty\">当前显示的指标暂无有效记录</div>';\n  var nav=function(offset,label){var target=d[idx+offset];return '<button '+(target?'data-day=\"'+esc(target.key)+'\"':'disabled')+' aria-label=\"'+(offset<0?'前一天':'后一天')+'\">'+label+'</button>'};\n  var detail=sel?'<div class=\"trend-summary\"><span class=\"sub\">'+esc(sel.key.slice(5)+' · '+sel.status)+'</span><div class=\"trend-nav\">'+nav(-1,'‹')+nav(1,'›')+'</div></div><div class=\"trend-detail\">'+[['上班',sel.inMinutes,'inMinutes'],['下班',sel.outMinutes,'outMinutes'],['实际工时',sel.workedMinutes,'workedMinutes'],['请假',sel.leaveMinutes,'leaveMinutes']].map(function(x){return '<div><small>'+x[0]+'</small><b>'+esc(trendValue(x[1],x[2]))+'</b></div>'}).join('')+'</div>':'<p class=\"trend-note\">点击图表选择日期。</p>';\n  return '<div class=\"section-head\" style=\"margin:0 0 8px\"><h3>打卡趋势</h3><span class=\"sub\">按所选月份</span></div><div class=\"trend-legend\">'+legend+'</div>'+chart+detail+'<p class=\"trend-note\">左轴为打卡时间，右轴为时长。橙色为实际工时，紫色为已记录请假时长，叠加显示但分别统计。灰色短横线为当天请假前的应出勤时长，团建免打卡不计请假、不补工时。缺卡不记为零。点击图例可隐藏指标，点击日期查看记录。</p>';\n}\nfunction render(){if(!model)return;document.body.dataset.theme=model.preferences.theme;var t=model.today;var weeks=model.weeks;var days=[].concat.apply([],weeks).filter(Boolean);var done=days.filter(function(d){return d.uiState==='normal'}).length;var todo=days.filter(function(d){return d.uiState==='warning'}).length;var bad=days.filter(function(d){return d.uiState==='abnormal'}).length;var pending=days.filter(function(d){return d.uiState==='pending'}).length;var active=days.filter(function(d){return d.uiState==='active'}).length;$('hero').innerHTML='<section class=\"card hero'+(t.checkoutMissing?' checkout-warning':'')+'\"><div class=\"hero-top\"><small>今日 · '+esc(model.todayKey)+'</small><span class=\"pill\">'+esc(t.status)+'</span></div><div class=\"hero-main\">'+esc(t.headline)+'</div><small>'+esc(t.subtitle)+'</small>'+(t.attendanceNote?'<small style=\"display:block;margin-top:6px;color:var(--bad);font-weight:600\">'+esc(t.attendanceNote)+'</small>':'')+'<div class=\"progress\" role=\"progressbar\" aria-valuenow=\"'+t.progress+'\" aria-valuemin=\"0\" aria-valuemax=\"100\"><i style=\"width:'+t.progress+'%\"></i></div><div class=\"hero-grid\">'+stats([['上班',t.clockIn],['下班',t.clockOut],['达标时间',t.target]])+'</div><small style=\"display:block;margin-top:10px\" role=\"status\">'+esc(t.checkText||'')+'</small><div class=\"actions\"><button class=\"secondary\" type=\"button\" id=\"check-today\" '+(model.busy||!model.canSync?'disabled':'')+'>'+(model.busy?'检查中…':'检查打卡')+'</button>'+(t.workday?'<button class=\"secondary\" id=\"team-today\" type=\"button\" '+(model.busy?'disabled':'')+'>'+(t.teamBuilding?'撤销团建':'确认今日团建')+'</button>':'')+(t.checkoutMissing?'<button class=\"secondary\" id=\"confirm-missed\" type=\"button\" '+(model.busy?'disabled':'')+'>'+(t.missedConfirmed?'撤销漏卡确认':'已无法返回 · 确认漏卡')+'</button>':'')+'</div>'+(t.checkoutMissing&&!t.missedConfirmed?'<div class=\"actions\"><button class=\"secondary\" type=\"button\" id=\"snooze-checkout\" '+(model.busy||t.snoozed?'disabled':'')+'>'+(t.snoozed?'已暂停提醒':'稍后提醒（5分钟）')+'</button></div>':'')+(t.warningResolved?'<div class=\"actions\"><button class=\"secondary\" type=\"button\" id=\"phone-warning\" '+(model.busy?'disabled':'')+'>解除手机警告</button></div><small style=\"display:block;margin-top:8px\">若系统未解除，请从控制中心关闭考勤警告专注模式；不会改变漏卡记录。</small>':'')+'</section>';$('month-summary').textContent='待查 '+pending+' · 进行中 '+active+' · 迟到 '+model.lateCount+' · 早退 '+model.earlyCount;$('metrics').innerHTML=metric(done,'正常','normal','good-text')+metric(todo,'待核查','todo','warn-text')+metric(bad,'确认异常','abnormal','bad-text');$('month-title').textContent=model.monthLabel;$('next').disabled=!model.canNext;$('prev').disabled=!model.canPrev;$('current').disabled=model.month===model.currentMonth;$('sync-status').textContent=model.syncText;$('sync').disabled=model.busy||!model.canSync;$('refresh').disabled=model.busy||!model.canSync;$('sync').textContent=model.busy?'同步中…':'补查本月';$('calendar').innerHTML=[].concat.apply([],weeks).map(function(d){if(!d)return '<div></div>';return '<button class=\"day '+d.uiState+(selected===d.key?' selected':'')+(d.key===model.todayKey?' today':'')+'\" data-day=\"'+d.key+'\" aria-label=\"'+esc(d.key+' '+d.status)+'\" '+(d.uiState==='future'?'disabled':'')+'><b>'+Number(d.key.slice(-2))+'</b><em>'+esc(tags[d.uiState])+'</em></button>'}).join('');var d=days.find(function(x){return x.key===selected});$('detail').innerHTML=d&&d.uiState!=='future'?'<section class=\"card\"><div class=\"detail-top\"><h2>'+esc(d.key.slice(5).replace('-',' 月 ')+' 日')+'</h2>'+pill(d)+'</div><div class=\"detail-grid\">'+stats([['上班',d.clockIn],['下班',d.clockOut],['实际工时',d.worked]])+'</div>'+line('系统原判',d.originalStatus)+line('本机判定',d.status)+(d.outSwipe!==d.clockOut?line('原始离场卡',d.outSwipe):'')+(d.leaveHours?line('已批准请假',d.leaveHours+' 小时'):'')+'<div class=\"actions\">'+(d.workday?'<button class=\"primary\" id=\"open-review\">核查与修正</button>':'')+'<button class=\"secondary\" id=\"refresh-day\" '+(model.busy||!model.canSync?'disabled':'')+'>查询此日</button></div></section>':'';$('averages').innerHTML=renderAttendanceTrends(model.trends);$('filters').innerHTML=[['todo','待核查'],['abnormal','确认异常'],['reviewed','已核实'],['pending','待查'],['all','全部']].map(function(x){return '<button class=\"mini '+(filter===x[0]?'on':'')+'\" data-filter=\"'+x[0]+'\">'+x[1]+'</button>'}).join('');var list=days.filter(function(d){if(d.uiState==='future')return false;switch(filter){case 'todo':return d.uiState==='warning';case 'abnormal':return d.uiState==='abnormal';case 'reviewed':return d.reviewed;case 'normal':return d.uiState==='normal';case 'pending':return d.uiState==='pending';default:return d.workday||d.reviewed}}).reverse();$('review-list').innerHTML=list.length?list.map(function(d){return '<button class=\"review-row\" data-day=\"'+d.key+'\" data-list=\"1\"><span class=\"date-chip\">'+d.key.slice(5).replace('-','/')+'</span><span class=\"grow\"><strong>'+esc(d.status)+'</strong><small>'+esc(d.clockIn+' – '+d.clockOut+' · '+d.worked)+'</small></span>'+pill(d)+'<span class=\"chevron\">›</span></button>'}).join(''):'<div class=\"empty\">暂无此类记录</div>'}window.setAttendanceModel=function(m){try{var old=model&&model.month;model=m;if(old!==m.month||!selected)selected=m.selected;render();var boot=$('boot-status');if(boot)boot.hidden=true;window.__attendanceRendered=true;return true}catch(error){window.attendanceBootError(error&&error.message||error);throw error}};var parentScrollY=null;function lockParentScroll(){if(parentScrollY!==null)return;parentScrollY=window.scrollY||window.pageYOffset||0;document.body.style.top=(-parentScrollY)+'px';document.documentElement.classList.add('modal-open');document.body.classList.add('modal-open')}function unlockParentScroll(){if(parentScrollY===null)return;var restoreY=parentScrollY;parentScrollY=null;document.body.classList.remove('modal-open');document.documentElement.classList.remove('modal-open');document.body.style.top='';window.scrollTo(0,restoreY)}function closeModal(){modalType='';draft=null;$('overlay').hidden=true;$('modal-content').innerHTML='';$('modal-content').scrollTop=0;unlockParentScroll()}function openModal(type,title,html){lockParentScroll();modalType=type;$('modal-title').textContent=title;$('modal-content').innerHTML=html;$('overlay').hidden=false;$('modal-content').scrollTop=0}var styleFamily='medium';function styleKey(family){return family==='small'?'widgetStyleSmall':family==='large'?'widgetStyleLarge':'widgetStyleMedium'}function transparentKey(family){return family==='small'?'transparentSmall':family==='large'?'transparentLarge':'transparentMedium'}function settings(){draft={theme:model.preferences.theme,remindMinutes:model.preferences.remindMinutes,widgetStyleSmall:model.preferences.widgetStyleSmall,widgetStyleMedium:model.preferences.widgetStyleMedium,widgetStyleLarge:model.preferences.widgetStyleLarge,transparentSmall:!!model.preferences.transparentSmall,transparentMedium:!!model.preferences.transparentMedium,transparentLarge:!!model.preferences.transparentLarge};styleFamily='medium';openModal('settings','考勤配置','<p class=\"sub\">组件样式按尺寸独立保存；修改后会预览当前尺寸，桌面组件下次刷新生效。</p><div class=\"field-title\">小组件样式</div><div class=\"style-tabs\" id=\"style-size-tabs\"></div><div class=\"widget-style-grid\" id=\"widget-style-options\"></div><div class=\"field-title\">透明背景</div><div class=\"options\" id=\"transparent-options\"></div><p class=\"muted-note\">各尺寸独立设置。透明主题颜色随系统浅色/深色外观自动切换，但不会读取壁纸本身的明暗。需要 iOS 27.2 或更高版本及新版 Scriptable；旧版自动保留主题背景。请以桌面实际显示为准。</p><button class=\"secondary style-preview\" id=\"preview-widget\">预览当前尺寸</button><div class=\"field-title\">组件配色</div><div class=\"options\" id=\"theme-options\"></div><div class=\"field-title\">提前下班提醒</div><div class=\"options\" id=\"reminder-options\"></div><div class=\"muted-note\">目标工时 '+model.targetHours+' 小时；提醒关闭后会取消已预约的提前通知。</div><div class=\"actions\"><button class=\"secondary\" data-close>关闭</button><button class=\"primary\" id=\"save-settings\">保存配置</button></div><div class=\"field-title\">账户与工具</div><button class=\"tool-row\" id=\"account\"><span>账号配置</span><span>'+esc(model.accountLabel)+' ›</span></button><button class=\"tool-row\" id=\"more-tools\"><span>其他工具</span><span>›</span></button>');drawOptions()}function drawWidgetStyles(){var tabs=[['small','小号'],['medium','中号'],['large','大号']];$('style-size-tabs').innerHTML=tabs.map(function(x){return '<button class=\"style-tab '+(styleFamily===x[0]?'on':'')+'\" data-style-family=\"'+x[0]+'\">'+x[1]+'</button>'}).join('');var current=draft[styleKey(styleFamily)];var options=[['cyber','赛博控制台','霓虹仪表 · 工时倒计时','04:28','运行中'],['fitness','运动环形','目标进度 · 工时累计','04h32m','目标进度'],['minimal','极简工时账本','清晰排版 · 每日记录','04:28','剩余工时'],['heatmap','月历热力图','整月状态 · 一目了然','15 天','本月考勤']];$('widget-style-options').innerHTML=options.map(function(x){return '<button class=\"widget-style-card '+(current===x[0]?'on':'')+'\" data-widget-style=\"'+x[0]+'\"><div class=\"style-sample '+x[0]+'\"><b>'+x[3]+'</b><span>'+x[4]+'</span><i></i></div><strong>'+x[1]+'</strong><small>'+x[2]+'</small></button>'}).join('')}function drawOptions(){ $('transparent-options').innerHTML=[['small','小号'],['medium','中号'],['large','大号']].map(function(x){var on=draft[transparentKey(x[0])];return '<button class=\"option '+(on?'on':'')+'\" id=\"transparent-'+x[0]+'\" aria-pressed=\"'+on+'\">'+x[1]+' · '+(on?'开启':'关闭')+'</button>'}).join('');$('theme-options').innerHTML=[['navy','深海蓝','#315fbd'],['teal','松石绿','#167e74'],['slate','岩灰','#5a637a']].map(function(x){return '<button class=\"option '+(draft.theme===x[0]?'on':'')+'\" data-theme-choice=\"'+x[0]+'\"><i class=\"swatch\" style=\"background:'+x[2]+'\"></i>'+x[1]+'</button>'}).join('');$('reminder-options').innerHTML=[5,15,30,45,60,0].map(function(x){return '<button class=\"option '+(draft.remindMinutes===x?'on':'')+'\" data-reminder=\"'+x+'\">'+(x?x+' 分钟':'关闭')+'</button>'}).join('');drawWidgetStyles()}function review(d){if(!d||!d.workday)return;draft={key:d.key,leaveHours:d.leaveHours||0};openModal('review','核查 '+d.key.slice(5),'<p class=\"sub\">原判：'+esc(d.originalStatus)+'</p><div class=\"detail-grid\">'+stats([['上班',d.clockIn],['下班',d.clockOut],['工时',d.worked]])+'</div><div class=\"actions\"><button class=\"primary\" data-quick-review=\"normal\">确认正常</button><button class=\"danger\" data-quick-review=\"abnormal\">确认异常</button><button class=\"secondary\" data-quick-review=\"team\">确认团建</button></div><div class=\"field-title\">请假时长（可选）</div><input class=\"form-control\" id=\"hours\" type=\"number\" inputmode=\"decimal\" min=\"0\" max=\"'+model.targetHours+'\" step=\"any\" value=\"'+d.leaveHours+'\"><button class=\"secondary\" id=\"save-review\" style=\"margin-top:8px\">按请假时长判断</button>'+(d.reviewed?'<button class=\"secondary\" id=\"reset-review\" style=\"margin-top:8px\">恢复原判</button>':''))}function account(){openModal('account','账号配置','<p class=\"sub\">账户信息通过 Scriptable 钥匙串保存。不会向页面回传已有密码。</p><div class=\"field-title\">账号</div><input class=\"form-control\" id=\"username\" autocomplete=\"username\" value=\"'+esc(model.accountUsername)+'\"><div class=\"field-title\">密码</div><input class=\"form-control\" type=\"password\" id=\"password\" autocomplete=\"current-password\" placeholder=\"'+(model.accountConfigured?'留空保留原密码（同账号）':'输入密码')+'\"><p class=\"muted-note\">设备标识首次保存账号时自动生成，并保存在本机钥匙串。</p><div class=\"actions\"><button class=\"secondary\" data-close>取消</button><button class=\"primary\" id=\"save-account\">保存账户</button></div>')}function tools(){openModal('tools','小组件与维护','<p class=\"sub\">使用原脚本的功能，组件预览及 诊断 可能弹出原生窗口。</p>'+[['previewSmall','预览小号小组件'],['previewMedium','预览中号小组件'],['previewLarge','预览大号组件'],['check','检查打卡'],['leave','离开公司检查'],['schedule9','预约工时提醒'],['near9','检查工时提醒'],['debug','系统诊断 · 复制报告'],['update','检查并更新脚本'],['rollback','回滚上次更新']].map(function(x){return '<button class=\"tool-row\" data-tool=\"'+x[0]+'\"><span>'+x[1]+'</span><span>›</span></button>'}).join('')+'<p class=\"muted-note\">更新前自动备份两份脚本，写回校验失败会尝试恢复。账号和考勤记录不会被更新覆盖。</p>')}function selectedDay(){return [].concat.apply([],model.weeks).find(function(d){return d&&d.key===selected})}function sendAndClose(action,data){emit(action,data);closeModal()}document.addEventListener('click',function(e){var b=e.target.closest('button,rect.trend-hit');if(!b||b.disabled||!model)return;var ds=b.dataset;if(ds.trendMetric&&trendMetrics[ds.trendMetric]){var m=ds.trendMetric;if(!trendVisible[m]||Object.keys(trendVisible).filter(function(k){return trendVisible[k]}).length>1){trendVisible[m]=!trendVisible[m];render()}return}if(ds.day){selected=ds.day;render();if(ds.list){var d=selectedDay();if(d&&d.workday)review(d)}return}if(ds.filter){filter=ds.filter;render();return}if(ds.themeChoice){draft.theme=ds.themeChoice;drawOptions();return}if(ds.reminder!==undefined){draft.remindMinutes=Number(ds.reminder);drawOptions();return}if(ds.styleFamily){styleFamily=ds.styleFamily;drawWidgetStyles();return}if(ds.widgetStyle){draft[styleKey(styleFamily)]=ds.widgetStyle;drawWidgetStyles();return}if(ds.quickReview){sendAndClose('review',{key:draft.key,decision:ds.quickReview,leaveHours:draft.leaveHours});return}if(ds.close!==undefined||b.id==='close'){closeModal();return}if(ds.tool){sendAndClose('tool',{name:ds.tool});return}switch(b.id){case 'settings':settings();break;case 'prev':emit('month',{offset:-1});break;case 'next':emit('month',{offset:1});break;case 'current':emit('month',{offset:0});break;case 'sync':emit('sync',{});break;case 'refresh':emit('refreshToday',{});break;case 'check-today':emit('checkToday',{});break;case 'team-today':draft={key:model.todayKey,confirmed:!model.today.teamBuilding};openModal('team',draft.confirmed?'确认今日团建':'撤销团建','<p class=\"muted-note\">'+(draft.confirmed?'确认后今天视为正常考勤，无需上下班打卡，不计漏卡。仅修改本机状态。':'撤销后恢复原始考勤判断。')+'</p><div class=\"actions\"><button class=\"secondary\" data-close>取消</button><button class=\"primary\" id=\"save-team\">确认</button></div>');break;case 'save-team':if(modalType==='team'&&draft)sendAndClose('teamToday',{key:draft.key,confirmed:draft.confirmed});break;case 'snooze-checkout':emit('snoozeCheckout',{});break;case 'phone-warning':emit('phoneWarning',{});break;case 'confirm-missed':if(model.busy||!model.today.checkoutMissing)return;var nextMissed=!model.today.missedConfirmed;draft={key:model.todayKey,missedConfirmed:nextMissed};openModal('missed',nextMissed?'确认无法返回打卡':'撤销漏卡确认','<p class=\"muted-note\">'+(nextMissed?'确认今天无法返回公司打卡？将标记为已确认漏卡。本次将占用一次漏卡机会。此操作只记录本机状态，不修改企业考勤。':'撤销后恢复未打下班卡警告，不会修改企业工卡。')+'</p><div class=\"actions\"><button type=\"button\" class=\"secondary\" data-close>取消</button><button type=\"button\" class=\"danger\" id=\"save-missed\">'+(nextMissed?'确认漏卡':'确认撤销')+'</button></div>');break;case 'save-missed':if(modalType!=='missed'||!draft||model.busy)return;sendAndClose('confirmMissed',{key:draft.key,confirmed:draft.missedConfirmed});break;case 'refresh-day':emit('refreshDay',{key:selected});break;case 'open-review':review(selectedDay());break;case 'transparent-small':case 'transparent-medium':case 'transparent-large':if(modalType!=='settings'||!draft)break;var tk=transparentKey(b.id.slice(12));draft[tk]=!draft[tk];drawOptions();break;case 'save-settings':sendAndClose('settings',{theme:draft.theme,remindMinutes:draft.remindMinutes,widgetStyleSmall:draft.widgetStyleSmall,widgetStyleMedium:draft.widgetStyleMedium,widgetStyleLarge:draft.widgetStyleLarge,transparentSmall:draft.transparentSmall,transparentMedium:draft.transparentMedium,transparentLarge:draft.transparentLarge,previewFamily:styleFamily,previewStyle:draft[styleKey(styleFamily)]});break;case 'preview-widget':emit('previewWidget',{family:styleFamily,style:draft[styleKey(styleFamily)],transparent:draft[transparentKey(styleFamily)]});break;case 'save-review':var val=$('hours').value;var h=Number(val);if(val===''||!Number.isFinite(h)||h<0||h>model.targetHours){toast('请输入有效的请假小时数');return}sendAndClose('review',{key:draft.key,decision:'auto',leaveHours:h});break;case 'reset-review':sendAndClose('resetReview',{key:draft.key});break;case 'account':account();break;case 'save-account':var u=$('username').value.trim(),p=$('password').value;if(!u||(!p&&(u!==model.accountUsername||!model.accountConfigured))){toast('请填写账号和密码');return}sendAndClose('account',{username:u,password:p});break;case 'more-tools':tools();break;case 'confirm-update':sendAndClose('tool',{name:'update'});break}});$('overlay').addEventListener('click',function(e){if(e.target===$('overlay'))closeModal()});$('overlay').addEventListener('touchmove',function(e){if(!e.target.closest('#modal-content'))e.preventDefault()},{passive:false});document.addEventListener('keydown',function(e){if(e.key==='Escape')closeModal()});\nwindow.__attendanceReady=true;\nwindow.__attendanceReadyAt=Date.now();\n})();\n\n</script></body></html>\n"
}

async function reviewAttendanceDay(day) {
    const detail = new Alert()
    detail.title = day.key + " · " + day.status
    const attendanceDetails = []
    if (day.lateMinutes > 0) attendanceDetails.push("迟到 " + formatRemainText(day.lateMinutes))
    if (day.earlyMinutes > 0) attendanceDetails.push("早退 " + formatRemainText(day.earlyMinutes))
    else if (day.workDeficitMinutes > 0) attendanceDetails.push("工时不足 " + formatRemainText(day.workDeficitMinutes))
    detail.message = "上班 " + day.clockIn + "　下班 " + day.clockOut + "\n实际工时 " + day.worked
        + (attendanceDetails.length ? "\n考勤异常：" + attendanceDetails.join(" · ") : "")
        + "\n系统原判：" + day.originalStatus + "\n本机判定：" + day.status + "\n请假：" + day.leaveHours + " 小时"
    if (!day.workday) { detail.addAction("关闭"); await detail.presentAlert(); return false }
    if (!CONFIG.USERNAME) { await presentMessage("无法核查", "请先配置账号"); return false }
    detail.addAction("按规则判断 / 记录请假")
    detail.addAction("确认正常")
    detail.addAction("确认异常")
    detail.addAction("确认团建 · 免打卡")
    if (day.review) detail.addDestructiveAction("撤销修正")
    detail.addCancelAction("取消")
    const action = await detail.presentAlert()
    if(action<0)return false
    const key="attendance-review-v1:"+CONFIG.USERNAME+":"+day.key
    if(action===4){if(Keychain.contains(key))Keychain.remove(key);return true}
    const decision=["auto","normal","abnormal","team"][action]
    if(!decision)return false
    if(decision!=="auto") {
        Keychain.set(key,JSON.stringify({leaveHours:decision==="team"?0:day.leaveHours||0,confirmed:decision==="normal"||decision==="team",decision,reviewedAt:new Date().toISOString()}))
        if(day.key===formatDateKey(new Date()) && normalAttendanceReview(readAttendanceReview(day.key))) { await clearReviewedAttendanceWarnings(); if(phoneWarningRequested()) { try { requestPhoneWarningRelease() } catch (_) {} } }
        return true
    }
    const input=new Alert()
    input.title="请假时长"
    input.addTextField("已批准请假小时数",String(day.leaveHours||0))
    input.addAction("保存")
    input.addCancelAction("取消")
    if(await input.presentAlert()!==0)return false
    const raw=input.textFieldValue(0).trim(), hours=Number(raw)
    if(!raw||!Number.isFinite(hours)||hours<0||hours>CONFIG.TARGET_HOURS){
        await presentMessage("无法保存","请输入有效请假时长。")
        return false
    }
    if(decision==="auto"&&!hours){if(Keychain.contains(key))Keychain.remove(key)}
    else Keychain.set(key,JSON.stringify({leaveHours:hours,confirmed:decision==="normal",decision,reviewedAt:new Date().toISOString()}))
    return true
}

/**
 * 根据所选月份已取得的工卡计算平均工时与打卡时刻。
 *
 * @param table 原生考勤统计表
 * @param days 所选月份的日期明细
 * @param palette 当前主题色
 * @author Kai
 * @date 2026/11/25 12:57
 */
function addAttendanceMonthlyStats(table, days, palette) {
    const workdays = days.filter(day => day.workday)
    // 分别统计三种样本，缺失工卡不会被当成零值计入平均。
    const mean = values => values.length ? values.reduce((sum, value) => sum + value, 0) / values.length : null
    const formatAverageClock = field => {
        const clocks = workdays.map(day => day[field]).filter(date => date && Number.isFinite(date.getTime()))
        const average = mean(clocks.map(date => date.getHours() * 60 + date.getMinutes()))
        if (average === null) return "—"
        const minutes = Math.round(average) % (24 * 60)
        return String(Math.floor(minutes / 60)).padStart(2, "0") + ":" + String(minutes % 60).padStart(2, "0")
    }
    const duration = mean(workdays.map(day => day.workedMs).filter(Number.isFinite))
    const row = new UITableRow()
    row.height = 68
    row.cellSpacing = 0
    row.backgroundColor = new Color(palette.paper)
    for (const [value, label] of [
        [duration === null ? "—" : formatShortDuration(duration), "平均工时"],
        [formatAverageClock("clockInAt"), "平均上班"],
        [formatAverageClock("clockOutAt"), "平均下班"]
    ]) {
        const item = row.addText(value, label)
        item.widthWeight = 1
        item.centerAligned()
        item.titleColor = new Color(palette.accent)
        item.titleFont = Font.boldSystemFont(17)
        item.subtitleColor = new Color(palette.muted)
        item.subtitleFont = Font.systemFont(10)
    }
    table.addRow(row)
}

/**
 * 以 iOS 原生弹出菜单管理组件主题与提前提醒。
 *
 * 设置独立于月历内容，不再把选项展开插入日历网格，避免页面跳动和布局变形。
 * @author Kai
 * @date 2026/11/25 13:20
 */
async function presentAttendanceSettings() {
    const themeOptions = [
        ["navy", "深海蓝"],
        ["teal", "松石绿"],
        ["slate", "岩灰"]
    ]
    const reminderOptions = [
        [5, "提前 5 分钟"],
        [15, "提前 15 分钟"],
        [30, "提前 30 分钟"],
        [45, "提前 45 分钟"],
        [60, "提前 60 分钟"],
        [0, "关闭提前提醒"]
    ]

    // 选完一项后回到设置首页，方便连续修改主题和提醒。
    while (true) {
        const preferences = readAttendancePreferences()
        const themeName = (themeOptions.find(item => item[0] === preferences.theme) || themeOptions[0])[1]
        const reminderName = (reminderOptions.find(item => item[0] === preferences.remindMinutes) || reminderOptions[0])[1]
        const menu = new Alert()
        menu.title = "考勤设置"
        menu.message = "组件主题：" + themeName + "\n提前提醒：" + reminderName + "\n\n选择要调整的项目"
        const styleLabels = { cyber: "赛博控制台", fitness: "运动环形", minimal: "极简工时账本", heatmap: "月历热力图" }
        menu.message += "\n小号：" + styleLabels[preferences.widgetStyleSmall]
            + "\n中号：" + styleLabels[preferences.widgetStyleMedium]
            + "\n大号：" + styleLabels[preferences.widgetStyleLarge]
        menu.addAction("管理页面配色")
        menu.addAction("提前下班提醒")
        menu.addAction("小组件样式")
        menu.addAction("透明背景")
        menu.addCancelAction("完成")
        const action = await menu.presentSheet()

        if (action === 0) {
            const picker = new Alert()
            picker.title = "管理页面配色"
            picker.message = "选择考勤管理页面与原生月历的配色"
            for (const [value, label] of themeOptions) {
                picker.addAction((preferences.theme === value ? "✓  " : "") + label)
            }
            picker.addCancelAction("返回")
            const index = await picker.presentSheet()
            if (index >= 0 && index < themeOptions.length) {
                const previous = readAttendancePreferences()
                try {
                    await saveAttendancePreferences({ ...previous, theme: themeOptions[index][0] }, previous)
                } catch (error) {
                    await presentMessage("保存设置失败", String(error && error.message ? error.message : error))
                }
            }
            continue
        }

        if (action === 1) {
            const picker = new Alert()
            picker.title = "提前下班提醒"
            picker.message = "达到目标工时前，提前多久通知你？"
            for (const [value, label] of reminderOptions) {
                picker.addAction((preferences.remindMinutes === value ? "✓  " : "") + label)
            }
            picker.addCancelAction("返回")
            const index = await picker.presentSheet()
            if (index >= 0 && index < reminderOptions.length) {
                const previous = readAttendancePreferences()
                try {
                    await saveAttendancePreferences({ ...previous, remindMinutes: reminderOptions[index][0] }, previous)
                } catch (error) {
                    await presentMessage("保存设置失败", String(error && error.message ? error.message : error))
                }
            }
            continue
        }

        if (action === 2) {
            const families = [["small", "小号"], ["medium", "中号"], ["large", "大号"]]
            const familyPicker = new Alert()
            familyPicker.title = "选择组件尺寸"
            families.forEach(item => familyPicker.addAction(item[1]))
            familyPicker.addCancelAction("返回")
            const familyIndex = await familyPicker.presentSheet()
            if (familyIndex < 0 || familyIndex >= families.length) continue
            const family = families[familyIndex][0]
            const key = widgetStyleKey(family)
            const stylePicker = new Alert()
            stylePicker.title = families[familyIndex][1] + "组件样式"
            const styleOptions = [["cyber", "赛博控制台"], ["fitness", "运动环形"], ["minimal", "极简工时账本"], ["heatmap", "月历热力图"]]
            styleOptions.forEach(item => stylePicker.addAction((preferences[key] === item[0] ? "✓  " : "") + item[1]))
            stylePicker.addCancelAction("返回")
            const styleIndex = await stylePicker.presentSheet()
            if (styleIndex >= 0 && styleIndex < styleOptions.length) {
                const previous = readAttendancePreferences()
                const style = styleOptions[styleIndex][0]
                await saveAttendancePreferences({ ...previous, [key]: style }, previous)
                const preview = new Alert()
                preview.title = "样式已保存"
                preview.message = "是否立即预览这个尺寸？"
                preview.addAction("预览")
                preview.addCancelAction("稍后")
                if (await preview.presentAlert() === 0) await runWidgetUpdate({ presentPreview: true, family, style })
            }
            continue
        }

        if (action === 3) {
            const families = [["small", "小号"], ["medium", "中号"], ["large", "大号"]]
            const picker = new Alert()
            picker.title = "透明背景"
            picker.message = "iOS 27.2 及以上支持；旧版保留原主题。点击尺寸切换开关。"
            families.forEach(([family, label]) => picker.addAction(label + " · " + (preferences[widgetTransparentKey(family)] ? "开启" : "关闭")))
            picker.addCancelAction("返回")
            const index = await picker.presentSheet()
            if (index >= 0 && index < families.length) {
                const family = families[index][0]
                const key = widgetTransparentKey(family)
                const previous = readAttendancePreferences()
                await saveAttendancePreferences({ ...previous, [key]: !previous[key] }, previous)
            }
            continue
        }

        break
    }
}

/**
 * 在原生月历中查看考勤并补查当前月份的缺失工卡。
 *
 * @param initialMonth 从小组件进入时传入的 yyyy-MM 月份
 * @author Kai
 * @date 2026/11/25 12:57
 */
async function presentNativeAttendanceHistory(initialMonth) {
    const table = new UITable()
    const todayKey = formatDateKey(now)
    const current = attendanceMonth()
    const checked = new Map()
    const holidays = {}
    const knownYears = new Set()
    // 翻月后的补查使用新的选月，已有查询结果仍可复用。
    let month = attendanceMonth(initialMonth)
    if (month > current) month = current
    let open = true
    let presented = false
    let syncing = false
    let syncFailed = false
    let monthChanged = false
    // 按日期保存选中项，自动补查后仍停留在用户正在看的那天。
    let selectedKey = month.getTime() === current.getTime() ? todayKey : formatDateKey(month)

    /**
     * 重绘选月日历，异常列表和日期格共用同一个核查入口。
     *
     * @author Kai
     * @date 2026/11/25 11:47
     */
    function draw() {
        const weeks = attendanceMonthWeeks(month).map(week => week.map(date =>
            date && formatDateKey(date) <= todayKey ? buildAttendanceHistoryDay(date, holidays, checked) : date
        ))
        const days = weeks.flat().filter(day => day && day.key)
        const warnings = days.filter(day => day.state === "warning")
        const normal = days.filter(day => day.state === "normal").length
        const pending = days.filter(day => day.workday && day.state === "neutral").length
        const selected = days.find(day => day.key === selectedKey)

        table.removeAllRows()
        const palette = { ...attendancePalette(), surface: "#FFFFFF", muted: "#687487", neutral: "#8491A2", warning: "#C24141", normal: "#168466", active: "#315FBD" }
        table.showSeparators = false

        // 页面标题卡片。
        const heading = new UITableRow()
        heading.height = 82
        heading.backgroundColor = new Color(palette.ink)
        const title = heading.addText(
            month.getFullYear() + " 年 " + (month.getMonth() + 1) + " 月",
            "考勤月历  ·  工时统计与异常核查"
        )
        title.titleFont = Font.boldSystemFont(24)
        title.titleColor = Color.white()
        title.subtitleFont = Font.systemFont(11)
        title.subtitleColor = new Color("#D2DCE8")
        table.addRow(heading)
        const td = buildAttendanceHistoryDay(now, holidays, checked)
        if (td.checkoutMissing) {
            const alertRow = new UITableRow(); alertRow.height = 60; alertRow.backgroundColor = new Color("#782626")
            const alertText = alertRow.addText(td.missedConfirmed ? "⚠ 已确认漏卡" : "⚠ 未打下班卡", td.missedConfirmed ? "已使用一次漏卡机会 · 点击撤销确认" : "工时已达标 · 点击确认无法返回")
            alertRow.dismissOnSelect = false
            alertRow.onSelect = async () => {
                const ask = new Alert(); ask.title = td.missedConfirmed ? "撤销漏卡确认" : "确认无法返回打卡"; ask.message = "仅记录本机漏卡状态，不修改企业原始考勤"; ask.addAction("确认"); ask.addCancelAction("取消")
                if(await ask.presentAlert() !== 0 || !CONFIG.USERNAME) return
                const key = missedCheckoutKey(todayKey); if(td.missedConfirmed) Keychain.remove(key); else {Keychain.set(key,"1"); clearCheckoutSnooze(); await cancelCheckoutEscalation()} draw(); table.reload(); if(!td.missedConfirmed) {try {requestPhoneWarningRelease()}catch(_) {await presentMessage("漏卡已记录","请从控制中心关闭考勤警告")}}
            }
            alertText.titleColor = Color.white(); alertText.subtitleColor = Color.white(); table.addRow(alertRow)
        }

        // 设置使用原生弹出层，不在日历中内联展开，保证月历网格始终稳定。
        const settingsRow = new UITableRow()
        settingsRow.height = 42
        settingsRow.backgroundColor = new Color(palette.surface)
        const settingsButton = settingsRow.addButton("⚙  考勤设置")
        settingsButton.widthWeight = 1
        settingsButton.centerAligned()
        settingsButton.titleFont = Font.semiboldSystemFont(12)
        settingsButton.titleColor = new Color(palette.accent)
        settingsButton.dismissOnTap = false
        settingsButton.onTap = async () => {
            await presentAttendanceSettings()
            draw()
        }
        table.addRow(settingsRow)

        // 月度状态概览。
        const metricsTitle = new UITableRow()
        metricsTitle.height = 34
        metricsTitle.backgroundColor = new Color(palette.surface)
        const metricsLabel = metricsTitle.addText("本月概况", "按已获取的工作日记录统计")
        metricsLabel.titleFont = Font.semiboldSystemFont(13)
        metricsLabel.titleColor = new Color(palette.ink)
        metricsLabel.subtitleFont = Font.systemFont(10)
        metricsLabel.subtitleColor = new Color(palette.muted)
        table.addRow(metricsTitle)

        const metrics = new UITableRow()
        metrics.height = 66
        metrics.cellSpacing = 0
        metrics.backgroundColor = new Color(palette.paper)
        for (const [count, label, tint] of [
            [normal, "正常", palette.normal],
            [warnings.length, "异常", palette.warning],
            [pending, "待查", palette.neutral]
        ]) {
            const metric = metrics.addText(String(count), label)
            metric.widthWeight = 1
            metric.centerAligned()
            metric.titleFont = Font.boldSystemFont(21)
            metric.titleColor = new Color(tint)
            metric.subtitleFont = Font.systemFont(10)
            metric.subtitleColor = new Color(palette.muted)
        }
        table.addRow(metrics)

        // 月份切换。
        const controls = new UITableRow()
        controls.height = 46
        controls.cellSpacing = 6
        controls.backgroundColor = new Color(palette.surface)
        for (const [label, date] of [
            ["‹ 上月", new Date(month.getFullYear(), month.getMonth() - 1, 1)],
            ["回到本月", current],
            ["下月 ›", new Date(month.getFullYear(), month.getMonth() + 1, 1)]
        ]) {
            const canNavigate = date <= current
            const cell = canNavigate ? controls.addButton(label) : controls.addText(label)
            cell.widthWeight = 1
            cell.centerAligned()
            cell.titleFont = Font.semiboldSystemFont(12)
            cell.titleColor = new Color(canNavigate ? palette.accent : "#B7C0CC")
            if (!canNavigate) continue
            cell.dismissOnTap = false
            cell.onTap = () => {
                if (date.getTime() === month.getTime()) return
                month = date
                selectedKey = date.getTime() === current.getTime() ? todayKey : formatDateKey(date)
                monthChanged = true
                syncFailed = false
                // 重新进入月份时重试失败查询，成功记录继续从快照读取。
                for (const [key, result] of checked) {
                    if (!result) checked.delete(key)
                }
                draw()
                startSync()
            }
        }
        table.addRow(controls)

        const calendarTitle = new UITableRow()
        calendarTitle.height = 36
        calendarTitle.backgroundColor = new Color(palette.surface)
        const calendarLabel = calendarTitle.addText("每日考勤", "点击日期查看工卡和核查记录")
        calendarLabel.titleFont = Font.semiboldSystemFont(13)
        calendarLabel.titleColor = new Color(palette.ink)
        calendarLabel.subtitleFont = Font.systemFont(10)
        calendarLabel.subtitleColor = new Color(palette.muted)
        table.addRow(calendarTitle)

        // 状态图例与日期网格使用相同的列间距，避免星期标题和日期错位。
        const legend = new UITableRow()
        legend.height = 32
        legend.cellSpacing = 3
        legend.backgroundColor = new Color(palette.surface)
        for (const [label, tint] of [
            ["✓ 正常", palette.normal],
            ["! 异常", palette.warning],
            ["● 进行中", palette.active],
            ["· 待查", palette.neutral],
            ["休 休息", "#9AA5B4"]
        ]) {
            const item = legend.addText(label)
            item.widthWeight = 1
            item.centerAligned()
            item.titleFont = Font.systemFont(9)
            item.titleColor = new Color(tint)
        }
        table.addRow(legend)

        const weekdays = new UITableRow()
        weekdays.cellSpacing = 3
        weekdays.height = 32
        weekdays.backgroundColor = new Color(palette.paper)
        for (const weekday of "一二三四五六日") {
            const label = weekdays.addText(weekday)
            label.widthWeight = 1
            label.titleFont = Font.semiboldSystemFont(11)
            label.titleColor = new Color(palette.muted)
            label.centerAligned()
        }
        table.addRow(weekdays)

        // 七列固定等宽；日期与状态符号放在同一格，选中日单独使用主题强调色。
        const dateColors = {
            normal: palette.normal,
            warning: palette.warning,
            active: palette.active,
            neutral: palette.neutral
        }
        const stateMarks = { normal: "✓", warning: "!", active: "●", neutral: "·" }
        for (const week of weeks) {
            const row = new UITableRow()
            row.height = 42
            row.cellSpacing = 3
            row.backgroundColor = new Color(palette.surface)

            for (const day of week) {
                if (!day || !day.key) {
                    const empty = row.addText(day ? String(day.getDate()) : " ")
                    empty.widthWeight = 1
                    empty.centerAligned()
                    empty.titleFont = Font.mediumSystemFont(12)
                    empty.titleColor = new Color("#C2CAD4")
                    continue
                }

                const isSelected = day.key === selectedKey
                const isToday = day.key === todayKey
                const mark = !day.workday ? "休" : (stateMarks[day.state] || "·")
                const titleText = (isToday ? "今" : isSelected ? "◆" : mark) + String(Number(day.key.slice(-2)))
                const cell = row.addButton(titleText)
                cell.widthWeight = 1
                cell.centerAligned()
                cell.titleFont = isSelected ? Font.boldSystemFont(13) : Font.semiboldSystemFont(12)
                cell.titleColor = new Color(isSelected
                    ? palette.accent
                    : day.workday ? (dateColors[day.state] || palette.neutral) : "#9AA5B4")
                cell.dismissOnTap = false
                cell.onTap = () => {
                    selectedKey = day.key
                    draw()
                }
            }
            table.addRow(row)
        }

        addAttendanceMonthlyStats(table, days, palette)

        if (selected) {
            const detail = new UITableRow()
            detail.height = 70
            detail.backgroundColor = new Color(palette.paper)
            const text = detail.addText(
                selected.key + "  ·  " + selected.status,
                "上班 " + selected.clockIn + "   ·   下班 " + selected.clockOut
                    + "   ·   工时 " + selected.worked
            )
            text.titleFont = Font.semiboldSystemFont(14)
            text.titleColor = new Color(palette.ink)
            text.subtitleFont = Font.systemFont(11)
            text.subtitleColor = new Color(palette.muted)
            table.addRow(detail)

            const action = new UITableRow()
            action.height = 44
            action.backgroundColor = new Color(palette.surface)
            const check = action.addButton("查看原始工卡与核查记录  ›")
            check.centerAligned()
            check.titleFont = Font.semiboldSystemFont(12)
            check.titleColor = new Color(palette.accent)
            check.dismissOnTap = false
            check.onTap = async () => {
                if (await reviewAttendanceDay(selected)) draw()
            }
            table.addRow(action)
        }

        const notice = new UITableRow()
        notice.height = 56
        notice.backgroundColor = new Color(palette.surface)
        const noticeText = notice.addText(
            "异常与待核查",
            syncing ? "正在补查本月考勤记录…"
                : syncFailed ? "补查中断，重新打开页面可重试"
                    : warnings.length ? warnings.length + " 个日期需要核查，点击下方项目处理"
                        : pending ? pending + " 个工作日等待补查"
                            : "本月暂无待核查异常"
        )
        noticeText.titleFont = Font.semiboldSystemFont(13)
        noticeText.titleColor = new Color(palette.ink)
        noticeText.subtitleFont = Font.systemFont(10)
        noticeText.subtitleColor = new Color(palette.muted)
        table.addRow(notice)

        for (const day of warnings) {
            const row = new UITableRow()
            row.height = 46
            row.backgroundColor = new Color("#FFF7F2")
            const check = row.addButton(day.key.slice(5) + "  ·  " + day.status + "  ›")
            check.leftAligned()
            check.titleFont = Font.mediumSystemFont(12)
            check.titleColor = new Color(palette.warning)
            check.dismissOnTap = false
            check.onTap = async () => {
                if (await reviewAttendanceDay(day)) draw()
            }
            table.addRow(row)
        }

        if (presented) table.reload()
    }

    /**
     * 依次补查所选月份的节假日表和缺失工卡。
     *
     * @author Kai
     * @date 2026/11/25 11:47
     */
    async function startSync() {
        if (syncing) return
        syncing = true
        draw()
        try {
            while (open) {
                monthChanged = false
                const year = month.getFullYear()
                if (!knownYears.has(year)) {
                    const cached = readAttendanceRecord("attendance-history-calendar-" + year)
                    holidays[year] = cached?.holidays
                    knownYears.add(year)
                    holidays[year] = await loadHistoryHolidays(year, cached)
                } else {
                    const next = attendanceMonthWeeks(month).flat().find(date => date
                        && formatDateKey(date) <= todayKey
                        && historyDayKind(date, holidays).workday
                        && !checked.has(formatDateKey(date))
                        && !readHistorySnapshot(date))
                    if (!next) break
                    const result = await getAttendanceSummary(next)
                    checked.set(formatDateKey(next), result.ok ? result : null)
                }
                if (open) draw()
            }
        } catch (error) {
            syncFailed = true
            console.log("考勤历史补查失败：" + String(error))
        } finally {
            syncing = false
            if (open) draw()
            if (open && monthChanged) startSync()
        }
    }

    draw()
    const closed = table.present(true)
    presented = true
    if (readStoredToken() || (CONFIG.USERNAME && CONFIG.PASSWORD && CONFIG.DEVICE_ID)) startSync()
    try {
        await closed
    } finally {
        open = false
    }
}


/**
 * 生成打开考勤月历的 Scriptable 链接。
 *
 * @param month 可选的目标月份，格式为 yyyy-MM
 * @return 考勤月历链接
 * @author Kai
 * @date 2026/11/25 11:47
 */
function getWeeklyAttendanceUrl(month) {
    const runUrl = URLScheme.forRunningScript()
    return runUrl + (runUrl.includes("?") ? "&" : "?") + "mode=week"
        + (month ? "&month=" + encodeURIComponent(month) : "")
}

// ==================== 大号组件 ====================

/**
 * 用本地快照绘制近期考勤汇总与日期状态。
 *
 * @param widget 承载统计区的桌面组件
 * @param data 本次刷新取得的今日考勤
 * @param count 展示的自然日数
 * @param standalone 是否单独展示统计
 * @author Kai
 * @date 2026/11/25 12:18
 */
function renderWidgetAttendanceStats(widget, data, count, standalone) {
    const dates = Array.from({ length: count }, (_, index) => addDays(now, index - count + 1))
    const holidays = {}
    for (const year of new Set(dates.map(date => date.getFullYear()))) {
        holidays[year] = readAttendanceRecord("attendance-history-calendar-" + year)?.holidays
    }
    // 组件只使用本地快照，历史详情页负责补查缺失日期。
    const checked = data.ok ? new Map([[formatDateKey(now), data]]) : new Map()
    const days = dates.map(date => buildAttendanceHistoryDay(date, holidays, checked))
    const normal = days.filter(day => day.state === "normal").length
    const warnings = days.filter(isWidgetPendingWarning).length
    const abnormal = days.filter(isWidgetReviewedAbnormal).length
    const settled = days.filter(day => day.workday && day.workedMs !== null)
    const average = settled.length
        ? formatShortDuration(settled.reduce((sum, day) => sum + day.workedMs, 0) / settled.length)
        : "—"
    addCompactHeader(widget, "近 " + count + " 天考勤")
    widget.addSpacer(5)
    const totals = widget.addText("达标 " + normal + " · 待核对 " + warnings + " · 已核异常 " + abnormal + " · 平均 " + average)
    totals.font = Font.boldSystemFont(standalone ? 15 : 12)
    totals.textColor = Color.white()
    totals.lineLimit = 1
    totals.minimumScaleFactor = 0.7

    // 按天显示与历史页一致的状态，用符号区分休息和无记录。
    const states = {
        normal: ["✓", "#166254"],
        active: ["·", "#225DA4"],
        warning: ["!", "#7A552A"],
        abnormal: ["×", "#8A3737"],
        neutral: ["?", "#3D5069"]
    }
    for (let start = 0; start < count; start += 7) {
        widget.addSpacer(6)
        const row = widget.addStack()
        row.spacing = 4
        for (const day of days.slice(start, start + 7)) {
            const stateKey = isWidgetReviewedAbnormal(day) ? "abnormal" : day.state
            const [symbol, color] = day.workday ? states[stateKey] : ["—", "#283649"]
            const tile = row.addStack()
            tile.layoutVertically()
            tile.setPadding(4, 4, 4, 4)
            tile.backgroundColor = new Color(color)
            tile.cornerRadius = 5
            tile.size = new Size(32, 33)
            for (const value of [day.key.slice(-2), symbol]) {
                const label = tile.addText(value)
                label.centerAlignText()
                label.font = Font.mediumSystemFont(10)
                label.textColor = Color.white()
            }
        }
    }
}

/**
 * 保存翻月动作指定的目标月份，供组件自动重绘时读取。
 *
 * @param actionId Scriptable 传入的交互动作标识
 * @return 是否处理了日历翻月动作
 * @author Kai
 * @date 2026/11/25 11:47
 */
function saveWidgetCalendarAction(actionId) {
    const match = /^attendance-month:(\d{4}-(?:0[1-9]|1[0-2]))$/.exec(String(actionId || ""))
    if (!match || !CONFIG.USERNAME || Number(match[1].slice(0, 4)) < 2000 || attendanceMonth(match[1]) > attendanceMonth()) return false
    Keychain.set("attendance-widget-month:" + CONFIG.USERNAME, match[1])
    return true
}

/**
 * 绘制大号桌面组件的七列月历和翻月入口。
 *
 * @param widget 承载月历的组件容器
 * @param data 本次刷新取得的今日考勤摘要
 * @param contentWidth 去掉两侧外边距后的可用宽度
 * @author Kai
 * @date 2026/11/25 13:00
 */
function renderWidgetMonthCalendar(widget, data, contentWidth, style = "heatmap", options = {}) {
    const stylePalette = widgetStylePalette(style)
    const todayKey = formatDateKey(now)
    const current = attendanceMonth()
    const savedMonth = attendanceMonth(readKeychainValue("attendance-widget-month:" + CONFIG.USERNAME))
    const month = savedMonth > current ? current : savedMonth
    const year = month.getFullYear()
    const monthKey = formatDateKey(month).slice(0, 7)
    const holidays = { [year]: readAttendanceRecord("attendance-history-calendar-" + year)?.holidays }
    const checked = data && data.ok ? new Map([[todayKey, data]]) : new Map()
    const weeks = attendanceMonthWeeks(month).map(week => week.map(date => {
        if (!date) return null
        const key = formatDateKey(date)
        return key <= todayKey
            ? buildAttendanceHistoryDay(date, holidays, checked)
            : { key, workday: false, state: "future" }
    }))
    const days = weeks.flat().filter(Boolean)
    const normal = days.filter(day => day.state === "normal").length
    const warnings = days.filter(isWidgetPendingWarning).length
    const abnormal = days.filter(isWidgetReviewedAbnormal).length
    const pending = days.filter(day => day.workday && day.state === "neutral").length

    // 先按可用宽度计算七列，横向留白由 createWidget 的统一 padding 控制。
    const gap = Number.isFinite(options.gap) ? options.gap : 4
    const width = Math.max(20, Math.floor((contentWidth - gap * 6) / 7))
    const gridWidth = width * 7 + gap * 6
    const header = widget.addStack()
    header.layoutHorizontally()
    header.size = new Size(gridWidth, 22)
    header.centerAlignContent()
    for (const offset of [-1, 0, 1]) {
        const button = header.addStack()
        button.centerAlignContent()
        if (offset === 0) {
            button.size = new Size(Math.max(80, gridWidth - 52), 22)
            button.addSpacer()
            const title = button.addText(monthKey + "  ·  ✓" + normal + "  !" + warnings + "  ×" + abnormal + "  ?" + pending)
            title.font = Font.boldSystemFont(10)
            title.textColor = widgetColor(stylePalette.text)
            title.lineLimit = 1
            title.minimumScaleFactor = 0.62
            title.url = getWeeklyAttendanceUrl(monthKey)
            button.addSpacer()
            continue
        }
        button.size = new Size(26, 22)
        const target = new Date(year, month.getMonth() + offset, 1)
        if (target > current) continue
        const key = formatDateKey(target).slice(0, 7)
        const symbol = button.addText(offset < 0 ? "‹" : "›")
        symbol.font = Font.boldSystemFont(18)
        symbol.textColor = widgetColor(stylePalette.accent)
        if (typeof button.setAction === "function" && Number.parseInt(Device.systemVersion(), 10) >= 17) {
            button.setAction(offset < 0 ? "上个月" : "下个月", { id: "attendance-month:" + key })
        } else {
            button.url = getWeeklyAttendanceUrl(key)
        }
    }

    widget.addSpacer(2)
    const weekdays = widget.addStack()
    weekdays.layoutHorizontally()
    weekdays.spacing = gap
    weekdays.size = new Size(gridWidth, 14)
    for (const day of "一二三四五六日") {
        const column = weekdays.addStack()
        column.centerAlignContent()
        column.size = new Size(width, 14)
        const label = column.addText(day)
        label.font = Font.systemFont(8)
        label.textColor = widgetColor(stylePalette.muted)
        label.centerAlignText()
    }

    const colors = style === "minimal"
        ? { normal: "#CBD9CF", warning: "#E7D7B6", abnormal: "#D9B6B0", active: "#343B36", neutral: "#D8DAD3", rest: "#E9EAE4", future: "#F0F1EC" }
        : { normal: stylePalette.good, warning: stylePalette.warning, abnormal: stylePalette.abnormal, active: stylePalette.accent, neutral: stylePalette.neutral, rest: stylePalette.cell, future: stylePalette.background2 }
    const tileText = style === "minimal" ? "#353A36" : "#FFFFFF"
    const calendarHeight = Math.max(120, Number.isFinite(options.height) ? options.height : Math.round(contentWidth * 0.46))
    const rowHeight = Math.max(18, Math.floor(calendarHeight / weeks.length))
    const fontSize = Number.isFinite(options.fontSize) ? options.fontSize : 10
    for (let weekIndex = 0; weekIndex < weeks.length; weekIndex++) {
        const week = weeks[weekIndex]
        widget.addSpacer(3)
        // 将剩余高度分配到行间，而不是留在组件上下两端。
        if (options.stretchRows && weekIndex > 0) widget.addSpacer(null)
        const row = widget.addStack()
        row.layoutHorizontally()
        row.spacing = gap
        row.size = new Size(gridWidth, rowHeight)
        for (const day of week) {
            const tile = row.addStack()
            tile.layoutHorizontally()
            tile.centerAlignContent()
            tile.size = new Size(width, rowHeight)
            if (!day) continue
            tile.cornerRadius = style === "minimal" ? 4 : 6
            tile.setPadding(1, 0, 1, 0)
            // Transparent palettes carry dynamic Color wrappers, not hexadecimal strings.
            const transparent = WIDGET_RENDER_STATE.transparent
            const fill = transparent
                ? (day.state === "future" ? stylePalette.background2
                    : !day.workday ? stylePalette.cell : widgetDayFillColor(day, stylePalette, stylePalette.accent))
                : (day.workday ? (isWidgetReviewedAbnormal(day) ? colors.abnormal : colors[day.state] || colors.future) : colors.rest)
            tile.backgroundColor = widgetColor(fill)
            // 左右使用等量弹性留白，让 1 位和 2 位日期都严格落在色块中心。
            tile.addSpacer()
            const label = tile.addText(String(Number(day.key.slice(-2))))
            label.font = Font.mediumSystemFont(fontSize)
            const foreground = transparent
                ? (day.state === "future" || !day.workday ? stylePalette.muted
                    : widgetDayStatusColor(day, stylePalette, stylePalette.accent))
                : (day.state === "future" ? stylePalette.muted : tileText)
            label.textColor = widgetColor(foreground)
            label.centerAlignText()
            label.lineLimit = 1
            tile.addSpacer()
        }
    }
}

/**
 * 大号沿用中号今日布局，并在下方追加当月考勤日历。
 *
 * @param widget 大号桌面组件
 * @param data 今日打卡摘要
 * @param contentWidth 去掉两侧外边距后的可用宽度
 * @author Kai
 * @date 2026/11/25 13:00
 */
async function renderLargeWidget(widget, data, contentWidth) {
    const today = widget.addStack()
    today.layoutVertically()
    // 用中号双列宽度估算其单行高度，扣除上下各 15 点的共同留白。
    // 固定此区域后，中号自己的弹性间距只在今日区域内分配。
    const height = Math.max(120, Math.round(homeScreenWidgetWidth("medium") / 2) - 48)
    today.size = new Size(contentWidth, height)
    await renderMediumWidget(today, data, contentWidth)
    // 稍微拉开今日卡片与月历，避免两区贴在一起。
    widget.addSpacer(14)
    renderWidgetMonthCalendar(widget, data, contentWidth)
}

// ==================== 小组件公共 UI ====================

/**
 * 绘制组件标题和右侧更新时间。
 *
 * @param widget 标题行所在的容器
 * @param titleText 组件标题
 * @param contentWidth 需与下方内容对齐时传入宽度
 * @author Kai
 * @date 2026/11/25 13:04
 */
function addCompactHeader(widget, titleText, contentWidth) {
  const row = widget.addStack()
  row.layoutHorizontally()
  row.centerAlignContent()
    // 约束标题横排的弹性间距，右侧时间不会单独延伸到卡片外。
    if (contentWidth !== undefined) row.size = new Size(contentWidth, 17)

  const title = row.addText(titleText)
  title.font = Font.boldSystemFont(13)
  title.textColor = Color.white()
  title.lineLimit = 1

  row.addSpacer()

  addNativeClock(row, Font.systemFont(10), "#B2C0D0")
}

function renderErrorBlock(widget, data) {
  const error = widget.addText(data.cacheMiss ? "需要更新" : "接口请求失败")
  error.font = Font.boldSystemFont(15)
  error.textColor = new Color("#FCA5A5")
  error.lineLimit = 1

  widget.addSpacer(5)

  const msg = widget.addText(data.error || "请检查账号、密码、网络或本机设备标识")
  msg.font = Font.systemFont(11)
  msg.textColor = new Color("#9CA3AF")
  msg.lineLimit = 4
  msg.minimumScaleFactor = 0.75
}

function addMiniLine(widget, label, value) {
  const row = widget.addStack()
  row.layoutHorizontally()
  row.centerAlignContent()

  const l = row.addText(label)
  l.font = Font.systemFont(10)
  l.textColor = new Color("#9CA3AF")
  l.lineLimit = 1

  row.addSpacer(5)

  const v = row.addText(value)
  v.font = Font.boldSystemFont(12)
  v.textColor = Color.white()
  v.lineLimit = 1
  v.minimumScaleFactor = 0.7

  widget.addSpacer(3)
}

/**
 * 按完成、计时、待核对或空闲状态绘制打卡格。
 *
 * @param parent 容纳信息格的横排
 * @param label 考勤项目名称
 * @param value 打卡时间或状态文案
 * @param state 打卡格的视觉状态
 * @param width 打卡格宽度
 * @author Kai
 * @date 2026/11/25 12:18
 */
function addInfoCell(parent, label, value, state, width) {
    const palette = attendancePalette()
    // 用边框和亮度辅助区分当前阶段。
    const colors = {
        done: ["#164640", "#348677", "#C5F7DF"],
        active: [palette.ink, palette.accent, "#FFFFFF"],
        warning: ["#502323", "#EF4444", "#FFD1D1"],
        idle: ["#243347", "#536881", "#B8C6D8"]
    }
    const [background, border, foreground] = colors[state]
    const cell = parent.addStack()
    cell.layoutVertically()
    cell.backgroundColor = new Color(background)
    cell.borderColor = new Color(border)
    cell.borderWidth = state === "active" ? 1.5 : 0.5
    cell.cornerRadius = 10
    cell.setPadding(6, 8, 6, 8)
    cell.size = new Size(width, 58)

    const title = cell.addText(label)
    title.font = Font.mediumSystemFont(11)
    title.textColor = new Color(foreground)
    title.lineLimit = 1

    cell.addSpacer(2)
    const detail = cell.addText(value)
    detail.font = Font.boldSystemFont(18)
    detail.textColor = new Color(foreground)
    detail.lineLimit = 1
    detail.minimumScaleFactor = 0.65
}

/**
 * 绘制上班首卡到目标时刻的工时进度。
 *
 * @param parent 进度条容器
 * @param data 今日考勤摘要
 * @param width 进度条宽度
 * @author Kai
 * @date 2026/11/25 12:18
 */
function addProgressBar(parent, data, width) {
    if (!data.hasClockIn) return

    // 进度使用组件刷新时刻，系统倒计时仍会独立推进。
    const ratio = widgetWorkProgress(data)
    const progressColor = missingCheckout(data) ? "#EF4444" : ratio >= 1 && data.hasOutRecord ? "#34D399" : attendancePalette().accent
    if (addNativeLinearProgress(parent, width, ratio, progressColor, "#374B66", 4)) return
    const track = parent.addStack()
    track.layoutHorizontally()
    track.backgroundColor = new Color("#374B66")
    track.cornerRadius = 2
    track.size = new Size(width, 4)
    const filled = Math.round(width * ratio)
    if (filled > 0) {
        const fill = track.addStack()
        fill.backgroundColor = new Color(progressColor)
        fill.cornerRadius = 2
        fill.size = new Size(filled, 4)
    }
    if (filled < width) track.addSpacer(width - filled)
}

// ==================== 状态文案 ====================

/**
 * 小组件主状态。未满 9 小时时，还差时长按小时和分钟显示。
 *
 * @param data 打卡摘要
 * @return 主文案、短文案、副文案和颜色
 * @author Kai
 * @date 2026/11/23 14:36
 */
function getStatusMeta(data) {
  if (!data || !data.ok) {
    return {
      mainText: "加载失败",
      shortText: "加载失败",
      subText: "请检查接口",
      color: "#FCA5A5"
    }
  }

  if (!data.hasClockIn) {
    return {
      mainText: "今日未打卡",
      shortText: "未打卡",
      subText: "暂无上班记录",
      color: "#FBBF24"
    }
  }

  const issue = attendanceStatusLabel(data)
  if (missingCheckout(data)) {
    return {
      mainText: checkoutWarningTitle(data) + "！",
      shortText: confirmedMissedCheckout() ? "已漏卡" : "漏打下班卡",
      subText: (confirmedMissedCheckout() ? "已使用一次漏卡机会" : "工时已满，请立即打卡")
          + (issue ? " · " + issue : ""),
      color: "#EF4444"
    }
  }

  if (issue) {
    const shortText = data.lateMinutes > 0 && data.earlyMinutes > 0
        ? "迟到/早退"
        : data.lateMinutes > 0 ? "迟到" : data.earlyMinutes > 0 ? "早退" : "工时不足"
    const timeText = data.hasOutRecord
        ? "下班卡 " + formatTime(data.latestOutTime)
        : "应下班 " + formatTime(data.expectedCheckoutTime || data.targetTime)
    return {
      mainText: issue,
      shortText,
      subText: "上班卡 " + formatTime(data.inTime) + " · " + timeText,
      color: "#EF4444"
    }
  }

  if (data.targetReached) {
    return {
      mainText: "考勤正常",
      shortText: "已打卡",
      subText: "上班卡 " + formatTime(data.inTime) + "，已达标",
      color: "#34D399"
    }
  }

  const remainText = formatRemainText(data.remainingMinutes || 0)
  if (data.hasOutRecord) {
    return {
      mainText: "还差 " + remainText,
      shortText: remainText,
      subText: "下班卡 " + formatTime(data.latestOutTime),
      color: "#F87171"
    }
  }

  return {
    mainText: "还差 " + remainText,
    shortText: remainText,
    subText: "可下班 " + formatTime(data.targetTime),
    color: "#60A5FA"
  }
}


// ==================== Debug 模式 ====================

// Diagnostic records deliberately contain no raw API payload, account values or tokens.
function maintenanceKey(kind) {
  return "attendance-maintenance-v1:"+kind+(kind==="update"?"":":"+CONFIG.USERNAME)
}
function writeMaintenanceRecord(kind, value) {
  try {
    const key=maintenanceKey(kind)
    if (value===null) { if (Keychain.contains(key)) Keychain.remove(key) }
    else Keychain.set(key,JSON.stringify(value))
  } catch (_) {}
}
function readMaintenanceRecord(kind) {
  return readAttendanceRecord(maintenanceKey(kind))
}
function recordAttendanceSync(day, data, error) {
  if (!CONFIG.USERNAME || day!==formatDateKey(new Date())) return
  let state="成功"
  if (!data?.ok) {
    const msg=String(error?.message || error || data?.error || "")
    state=/token|401|403|登录|认证/i.test(msg)?"认证失败":/timeout|network|连接|超时|网络/i.test(msg)?"网络异常":"查询失败"
  }
  writeMaintenanceRecord("sync",{at:new Date().toISOString(),state})
}
function recordWidgetDiagnostic(widget, data, family, style, layout) {
  if (!config.runsInWidget || !CONFIG.USERNAME) return
  writeMaintenanceRecord("widget-"+family,{at:new Date().toISOString(),
    next:widget.refreshAfterDate instanceof Date ? widget.refreshAfterDate.toISOString() : null,
    style,layout:layout||"default",transparent:WIDGET_RENDER_STATE.transparent,
    data:data?.isRestDay?"休息日 · 本地历史":data?.ok?(data.isCached?"缓存":"实时查询"):"不可用"})
}
function diagnosticTime(value) {
  const d=value ? new Date(value) : null
  return d && Number.isFinite(d.getTime()) ? formatDateKey(d)+" "+formatTime(d) : "暂无"
}
async function buildDiagnosticReport() {
  const lines=["考勤助手 · 系统诊断","运行版本：V"+ATTENDANCE_VERSION+" / "+ATTENDANCE_BUILD,
    "系统："+Device.systemVersion(),
    "账号配置："+(CONFIG.USERNAME && CONFIG.PASSWORD && CONFIG.DEVICE_ID?"完整":"未完整配置"),
    "登录凭据："+(readStoredToken()?"本机存在（不代表仍有效）":"未保存")]
  try {
    const test=new ListWidget()
    lines.push("原生进度 API："+(typeof test.addProgress==="function"?"支持":"不支持"),
      "透明背景 API："+(supportsTransparentWidgetBackground(test)?"支持":"不支持"))
  } catch (_) {}
  try {
    const entries=await readUpdateTargets(scriptFileManager()), update=readMaintenanceRecord("update")
    const same=entries.length>0 && entries.every(e=>e.source!==null && e.source===entries[0].source)
    lines.push("主脚本与检查脚本："+(same?"一致":"缺失或不同步"))
    for (const e of entries) {
      // Never include filesystem paths; they can contain personal identifiers.
      const kind=e.path.endsWith("/AttendanceCheck.js")?"检查脚本":e.path.endsWith("/AttendanceHelper.js")?"主脚本":"当前入口"
      lines.push(kind+"："+(e.source===null?"缺失":"V"+sourceVersion(e.source)+" / "+sourceFingerprint(e.source)))
    }
    const installed=entries.find(e=>e.path===module.filename)
    if (installed?.source && update?.fingerprint===sourceFingerprint(installed.source) && update.commit)
      lines.push("磁盘源码提交："+update.commit)
    else lines.push("磁盘源码提交：未记录或已变化")
    lines.push("上次更新："+diagnosticTime(update?.at))
    const b=updateBackupLocation()
    lines.push("本地备份："+(b.fm.fileExists(b.path)?"存在":"暂无"))
  } catch (_) { lines.push("本地脚本：无法读取") }
  const sync=readMaintenanceRecord("sync"), data=loadCachedAttendanceSummary()
  lines.push("上次实时查询："+diagnosticTime(sync?.at)+" · "+(sync?.state||"暂无"),
    "今日缓存："+(data?.ok?diagnosticTime(data.snapshotUpdatedAt):"暂无有效缓存"))
  if (data?.ok) {
    const progress=getAttendanceProgress(data)
    lines.push("工时："+formatShortDuration(progress.elapsedMs)+" / "+formatShortDuration(progress.requiredMs),
      "完成率："+Math.floor(progress.ratio*100)+"%",
      "状态："+(data.hasOutRecord && data.targetReached?"已确认下班":missingCheckout(data)?"下班卡待确认":data.hasClockIn?"进行中":"未打卡"))
  }
  const prefs=readAttendancePreferences()
  for (const family of ["small","medium","large","extraLarge","accessoryRectangular","accessoryCircular","accessoryInline"]) {
    const last=readMaintenanceRecord("widget-"+family)
    if (!last && !["small","medium","large"].includes(family)) continue
    const key=widgetStyleKey(family), tkey=widgetTransparentKey(family)
    lines.push(family+"："+(last?last.style:prefs[key])+" / 透明"+(last?(last.transparent?"生效":"关闭或不支持"):(prefs[tkey]?"已设置":"关闭")),
      "  渲染："+diagnosticTime(last?.at)+" · "+(last?.data||"暂无"),
      "  下次请求："+diagnosticTime(last?.next))
  }
  lines.push("提示：刷新时间由 iOS 调度；报告不包含账号、密码、设备编号、Token 或原始接口数据。")
  return lines.join("\n")
}
async function handleDebug() {
  while (true) {
    const report=await buildDiagnosticReport()
    const alert=new Alert()
    alert.title="系统诊断"
    alert.message=report
    alert.addAction("复制诊断报告")
    alert.addAction("检查实时网络与考勤")
    alert.addCancelAction("关闭")
    const choice=await alert.presentAlert()
    if (choice===0) { Pasteboard.copyString(report);return }
    if (choice!==1) return
    await getAttendanceSummary()
  }
}

// ==================== 工具函数：接口数据读取 ====================

function unwrapPayload(raw) {
  if (!raw) {
    return raw
  }

  let obj = raw

  const possible = [
    raw.data,
    raw.result,
    raw.content,
    raw.response,
    raw.body
  ]

  for (const item of possible) {
    if (item) {
      obj = item
      break
    }
  }

  if (Array.isArray(obj)) {
    return obj.length > 0 ? obj[0] : null
  }

  if (obj && Array.isArray(obj.records)) {
    return obj.records.length > 0 ? obj.records[0] : obj
  }

  if (obj && Array.isArray(obj.list)) {
    return obj.list.length > 0 ? obj.list[0] : obj
  }

  if (obj && Array.isArray(obj.rows)) {
    return obj.rows.length > 0 ? obj.rows[0] : obj
  }

  return obj
}

function deepPick(obj, keys) {
  if (!obj) {
    return undefined
  }

  const keySet = keys.map(k => String(k).toLowerCase())
  const visited = new Set()

  function search(value, depth) {
    if (!value || depth > 6) {
      return undefined
    }

    if (typeof value !== "object") {
      return undefined
    }

    if (visited.has(value)) {
      return undefined
    }

    visited.add(value)

    if (Array.isArray(value)) {
      for (const item of value) {
        const found = search(item, depth + 1)
        if (found !== undefined && found !== null && found !== "") {
          return found
        }
      }

      return undefined
    }

    const names = Object.keys(value)

    for (const name of names) {
      if (keySet.includes(String(name).toLowerCase())) {
        const v = value[name]

        if (v !== undefined && v !== null && v !== "") {
          return v
        }
      }
    }

    for (const name of names) {
      const v = value[name]

      if (v && typeof v === "object") {
        const found = search(v, depth + 1)

        if (found !== undefined && found !== null && found !== "") {
          return found
        }
      }
    }

    return undefined
  }

  return search(obj, 0)
}


// ==================== 工具函数：时间 ====================

function parseAnyDateTime(value, dateStr) {
  if (!value) {
    return null
  }

  if (value instanceof Date) {
    return isNaN(value.getTime()) ? null : value
  }

  const s = String(value).trim()

  if (!s) {
    return null
  }

  // 时间戳：秒
  if (/^\d{10}$/.test(s)) {
    const d = new Date(Number(s) * 1000)
    return isNaN(d.getTime()) ? null : d
  }

  // 时间戳：毫秒
  if (/^\d{13}$/.test(s)) {
    const d = new Date(Number(s))
    return isNaN(d.getTime()) ? null : d
  }

  // 只有时间，例如 08:29 或 08:29:00
  if (/^\d{1,2}:\d{2}(:\d{2})?$/.test(s)) {
    return parseDateTime(dateStr || formatDateKey(now), s)
  }

  // 日期时间，例如 2026-07-23 08:29:00
  const normalized = s.replace(" ", "T")
  const d = new Date(normalized)

  if (!isNaN(d.getTime())) {
    return d
  }

  return null
}

function parseDateTime(dateStr, timeStr) {
  if (!dateStr || !timeStr) {
    return null
  }

  let date = String(dateStr).trim()
  let time = String(timeStr).trim()

  if (date.includes("T")) {
    date = date.split("T")[0]
  }

  if (date.includes(" ")) {
    date = date.split(" ")[0]
  }

  date = date.replace(/\//g, "-")

  if (/^\d{1,2}:\d{2}$/.test(time)) {
    const parts = time.split(":")
    const h = parts[0].padStart(2, "0")
    const m = parts[1].padStart(2, "0")
    time = `${h}:${m}:00`
  }

  if (/^\d{1,2}:\d{2}:\d{2}$/.test(time)) {
    const parts = time.split(":")
    const h = parts[0].padStart(2, "0")
    const m = parts[1].padStart(2, "0")
    const s = parts[2].padStart(2, "0")
    time = `${h}:${m}:${s}`
  }

  const d = new Date(`${date}T${time}`)

  if (isNaN(d.getTime())) {
    return null
  }

  return d
}

function formatTime(date) {
  if (!date) {
    return "--"
  }

  const h = String(date.getHours()).padStart(2, "0")
  const m = String(date.getMinutes()).padStart(2, "0")

  return `${h}:${m}`
}

function formatDuration(ms) {
  if (!ms || ms < 0) {
    return "0小时0分钟"
  }

  const totalMinutes = Math.floor(ms / 1000 / 60)
  const h = Math.floor(totalMinutes / 60)
  const m = totalMinutes % 60

  return `${h}小时${m}分钟`
}

function formatShortDuration(ms) {
  if (!ms || ms < 0) {
    return "0h0m"
  }

  const totalMinutes = Math.floor(ms / 1000 / 60)
  const h = Math.floor(totalMinutes / 60)
  const m = totalMinutes % 60

  return `${h}h${m}m`
}

function formatCountdown(ms) {
  if (!ms || ms <= 0) {
    return "已达标"
  }

  return formatRemainText(Math.ceil(ms / 1000 / 60))
}

/**
 * 剩余工时，按小时和分钟书写
 *
 * 不足 1 小时只写分钟。整小时不补 0 分钟。
 *
 * @param minutes 剩余分钟
 * @return 如 1小时20分钟、2小时、5分钟
 * @author Kai
 * @date 2026/11/23 14:36
 */
function formatRemainText(minutes) {
  const total = Math.max(0, Math.round(Number(minutes) || 0))
  const hours = Math.floor(total / 60)
  const mins = total % 60

  if (hours <= 0) {
    return mins + "分钟"
  }

  if (mins <= 0) {
    return hours + "小时"
  }

  return hours + "小时" + mins + "分钟"
}

/**
 * 通知和状态标题里的还差时长
 *
 * @param minutes 剩余分钟
 * @return 如 还差 1小时20分钟
 * @author Kai
 * @date 2026/11/23 14:36
 */
function formatRemainTitle(minutes) {
  return "还差 " + formatRemainText(minutes)
}

/**
 * 锁屏圆形里的还差时长，空间只够时和分
 *
 * @param minutes 剩余分钟
 * @return 如 1时20分、2时、5分
 * @author Kai
 * @date 2026/11/23 14:36
 */
function formatRemainCompact(minutes) {
  const total = Math.max(0, Math.round(Number(minutes) || 0))
  const hours = Math.floor(total / 60)
  const mins = total % 60

  if (hours <= 0) {
    return mins + "分"
  }

  if (mins <= 0) {
    return hours + "时"
  }

  return hours + "时" + mins + "分"
}

function formatDateKey(date) {
  const y = date.getFullYear()
  const m = String(date.getMonth() + 1).padStart(2, "0")
  const d = String(date.getDate()).padStart(2, "0")

  return `${y}-${m}-${d}`
}

/**
 * 判断是否为中国工作日，含调休补班
 *
 * timor.tech 的 type：0 工作日，1 周末，2 节假日，3 调休补班。
 *
 * @param date 待判断日期
 * @return 是工作日时返回 true
 * @author Kai
 * @date 2026/11/19 20:50
 */
async function isChinaWorkday(date) {
  const dateKey = formatDateKey(date)
  const cacheKey = "china-workday-" + dateKey

  try {
    if (Keychain.contains(cacheKey)) {
      const cached = JSON.parse(Keychain.get(cacheKey))
      const ageMs = Date.now() - cached.savedAt

      if (ageMs < CONFIG.HOLIDAY_CACHE_HOURS * 60 * 60 * 1000) {
        return cached.isWorkday
      }
    }
  } catch (e) {
    // 缓存坏了就重新请求
  }

  try {
    const url = CONFIG.HOLIDAY_API_BASE + "/" + encodeURIComponent(dateKey)
    const req = new Request(url)
    req.method = "GET"
    req.timeoutInterval = 8
    req.headers = {
      "Content-Type": "application/json"
    }

    const json = await req.loadJSON()
    if (!json || json.code !== 0 || !json.type) {
      throw new Error("节假日接口返回异常")
    }

    const type = Number(json.type.type)
    const isWorkday = type === 0 || type === 3

    Keychain.set(cacheKey, JSON.stringify({
      date: dateKey,
      isWorkday: isWorkday,
      type: type,
      name: json.type.name || "",
      savedAt: Date.now()
    }))

    return isWorkday
  } catch (e) {
    if (CONFIG.HOLIDAY_FALLBACK_TO_WEEKDAY) {
      return isNormalWeekday(date)
    }
    return false
  }
}

/**
 * 节假日接口失败时，按周一到周五判断
 *
 * @param date 待判断日期
 * @return 是工作日时返回 true
 * @author Kai
 * @date 2026/11/19 20:50
 */
function isNormalWeekday(date) {
  const day = date.getDay()
  return day >= 1 && day <= 5
}


// ==================== 工具函数：小组件 / 通知 ====================

/**
 * 小组件点击跳转的快捷指令地址
 *
 * 使用 x-callback-url，并带本次渲染时间戳，减轻点一下没反应。
 *
 * @return shortcuts URL
 * @author Kai
 * @date 2026/11/19 20:50
 */
function getWidgetUrl() {
  const name = encodeURIComponent(CONFIG.SHORTCUT_NAME)
  return "shortcuts://x-callback-url/run-shortcut?name=" + name + "&_n=" + Date.now()
}

/**
 * 下次建议刷新时间
 *
 * 早上未打卡时按间隔查询。倒计时由系统推进，进度条随组件刷新更新。
 * 已到可下班时间或未打卡且过了早上窗口，就等到下一个早上。
 *
 * @param data 打卡摘要
 * @param refreshProgress 是否在达标前刷新进度条
 * @return 刷新时间
 * @author Kai
 * @date 2026/11/25 11:30
 */
function getNextWidgetRefreshDate(data, refreshProgress = false) {
  const start = morningRefreshOn(now)
  const end = clockOn(now, CONFIG.MORNING_REFRESH_END)
  // Native clock timers are anchored to local midnight, so request one daily
  // snapshot refresh shortly after midnight to reset that anchor.
  const midnightRefresh = new Date(now)
  midnightRefresh.setHours(24, 0, 30, 0)
  const beforeMidnight = date => new Date(Math.min(date.getTime(), midnightRefresh.getTime()))

  // Progress bars remain render-time snapshots; countdown and elapsed labels update natively.
  if (showsLiveCountdown(data)) {
    const next = refreshProgress
      ? new Date(Math.min(data.targetTime.getTime(), Date.now() + 15 * 60000))
      : data.targetTime
    return beforeMidnight(next)
  }

  if (missingCheckout(data)) {
    return beforeMidnight(new Date(Date.now() + 10 * 60000))
  }
  if (data && data.ok && data.hasClockIn) {
    return beforeMidnight(morningRefreshOn(addDays(now, 1)))
  }

  if (now.getTime() < start.getTime()) {
    return beforeMidnight(start)
  }

  if (now.getTime() < end.getTime()) {
    return beforeMidnight(new Date(Date.now() + CONFIG.MORNING_REFRESH_MINUTES * 60 * 1000))
  }

  return beforeMidnight(morningRefreshOn(addDays(now, 1)))
}

/**
 * 中号小组件去掉内边距后的内容宽度
 *
 * 三个信息格按去掉两侧内边距后的宽度平分。
 *
 * @param horizontalPadding 每侧的外边距，默认 10 点
 * @return 内容宽度，单位是点
 * @author Kai
 * @date 2026/11/25 13:00
 */
function mediumWidgetContentWidth(horizontalPadding = 10) {
    // 与标题行使用相同的内容边界，避免卡片和进度条提前结束。
    return homeScreenWidgetWidth("medium") - horizontalPadding * 2
}

/**
 * 按机型估算桌面小组件宽度
 *
 * @param family 小组件尺寸，中号和大号在 iPhone 上使用相同的横向跨度
 * @return 小组件宽度，单位是点
 * @author Kai
 * @date 2026/11/24 17:47
 */
function homeScreenWidgetWidth(family) {
  const screen = Device.screenSize()
  const key = Math.round(screen.width) + "x" + Math.round(screen.height)
  const mediumWidths = {
    "320x568": 292,
    "375x667": 329,
    "375x812": 329,
    "390x844": 338,
    "393x852": 338,
    "402x874": 364,
    "414x736": 348,
    "414x896": 360,
    "428x926": 364,
    "430x932": 364,
    "440x956": 364
  }

  if ((family === "medium" || family === "large") && mediumWidths[key]) {
    return mediumWidths[key]
  }

  if (Device.isPad && Device.isPad()) {
    return Math.round((screen.width - 90) / 2)
  }

  return mediumWidths["390x844"]
}

/**
 * 某一天的早上刷新时刻
 *
 * @param day 目标日期
 * @return 当天早上开始拉上班卡的时间
 * @author Kai
 * @date 2026/11/23 18:24
 */
function morningRefreshOn(day) {
  return clockOn(day, CONFIG.MORNING_REFRESH_START)
}

/**
 * 把日期定到当天的某个时分
 *
 * @param day 目标日期
 * @param hhmm 时分，格式 HH:mm
 * @return 当天的这个时刻
 * @author Kai
 * @date 2026/11/23 18:24
 */
function clockOn(day, hhmm) {
  const parts = String(hhmm || "08:00").split(":")
  return new Date(
      day.getFullYear(),
      day.getMonth(),
      day.getDate(),
      Number(parts[0]) || 0,
      Number(parts[1]) || 0,
      0,
      0
  )
}

/**
 * 日期加减天数
 *
 * @param day 起始日期
 * @param days 增加的天数，负数表示往前
 * @return 新日期
 * @author Kai
 * @date 2026/11/23 18:24
 */
function addDays(day, days) {
  const next = new Date(day.getTime())
  next.setDate(next.getDate() + days)
  return next
}

/**
 * 通知第二行：上班卡和下班卡分开写
 *
 * 已打下班卡时显示下班时间。还没打时下班卡写未打，后面附上可下班时间。
 *
 * @param data 打卡摘要
 * @return 一行打卡时间
 * @author Kai
 * @date 2026/11/23 14:36
 */
function formatNotifyTimes(data) {
  const start = data.hasClockIn ? formatTime(data.inTime) : "--"
  let text = "上班卡 " + start
  const issue = attendanceStatusLabel(data)

  if (data.hasOutRecord && data.latestOutTime) {
    return text + " · 下班卡 " + formatTime(data.latestOutTime) + (issue ? " · " + issue : "")
  }

  text += " · 下班卡 未打"
  if (data.targetTime) text += " · 可下班 " + formatTime(data.targetTime)
  if (issue) text += " · " + issue
  return text
}

/**
 * 只占标题和副标题两行的通知。Scriptable 不能改通知图标。
 *
 * @param title 第一行
 * @param subtitle 第二行
 * @author Kai
 * @date 2026/11/19 20:43
 */
async function notifyCheckoutSuccessOnce(data, dateKey) {
  if (dateKey === formatDateKey(new Date()) && todayNormalReview()) return false
  if (!CONFIG.USERNAME || !data?.ok || data.isCached || !data.hasClockIn ||
      !data.hasOutRecord || !data.targetReached || !data.inTime || !data.latestOutTime) return false
  const today = formatDateKey(new Date())
  if (dateKey !== today || String(data.date || "").split("/").join("-").slice(0, 10) !== today) return false
  const checkoutMs = data.latestOutTime.getTime()
  if (!Number.isFinite(checkoutMs) || checkoutMs > Date.now() ||
      formatDateKey(data.latestOutTime) !== today ||
      !getAttendanceProgress(data).reached) return false
  // Reuse the previous near9 completion key to avoid duplicate success notifications after upgrading.
  const key = "targetReached-" + CONFIG.USERNAME + ":" + today + "-done"
  const claim = "pending:" + Date.now() + ":" + Math.random()
  try {
    if (Keychain.contains(key)) {
      const previous = String(Keychain.get(key))
      if (previous === "1" || !previous.startsWith("pending:") ||
          Date.now() - Number(previous.split(":")[1]) < 120000) return false
    }
    Keychain.set(key, claim)
    if (Keychain.get(key) !== claim) return false
    const n = new Notification()
    // A stable notification identifier also reduces duplicate pending requests from overlapping runs.
    n.identifier = "attendance-helper-checkout-success-" + today
    n.title = "✅ 今日考勤完成，辛苦了！"
    n.subtitle = "下班 " + formatTime(data.latestOutTime) + " · 工时 " + formatDuration(getAttendanceProgress(data).elapsedMs)
    n.sound = "default"
    n.openURL = "scriptable:///run?scriptName=AttendanceHelper&mode=manage"
    await n.schedule()
    if (Keychain.get(key) === claim) Keychain.set(key, "1")
    return true
  } catch (e) {
    try { if (Keychain.contains(key) && Keychain.get(key) === claim) Keychain.remove(key) } catch (_) {}
    // Notification failure must not invalidate a successfully fetched attendance record.
    return false
  }
}

async function notifyBrief(title, subtitle) {
  const n = new Notification()
  n.title = title
  n.subtitle = subtitle
  n.sound = "default"
  await n.schedule()
}

async function notify(title, body) {
  const n = new Notification()
  n.title = title
  n.body = body
  n.sound = "default"
  await n.schedule()
}