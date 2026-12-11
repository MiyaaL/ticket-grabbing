/**
 * 票星球卡点抢票脚本（实机校准适配 vivo X200 Pro：1260×2800，Android 15/16 / OriginOS 5-6，票星球 v4.71.0 Flutter）
 *
 * 运行环境：AutoX.js v6.5.8（Mozilla Rhino 引擎）
 * 适用场景：票星球 App（com.piaoyou.piaoxingqiu）首发卡点抢票与实名制演出自动下单（到支付页停手响铃）
 *
 * 使用前准备（强烈建议）：
 * 1. 先在票星球 App 内维护好实名观演人、默认收货地址，并尽量在目标演出页完成「抢票准备」；
 * 2. 授予 AutoX.js 无障碍服务、悬浮窗、「后台弹出界面」与所有文件访问权限，并将 AutoX.js 设为允许后台高耗电 + 多任务加锁；
 * 3. 【首次请先演练】将下方 isDebug 改为 true（或直接运行 PiaoXingQiuGo_debug.js），在任意当前在售的实名制演出上完整跑一遍：
 *    脚本会自动完成 详情页 -> 选场次/票档/张数 -> 确认订单页勾选实名观演人，并在点击「去支付」前安全停止（绝不下单支付）；
 * 4. 启动后默认 autoLaunchApp = false（避免触发开屏广告重置已打开的演出页），请直接通过手机多任务切回票星球目标演出详情页；
 * 5. 合规与安全说明：本脚本仅使用系统标准无障碍接口模拟人工操作，绝不绕过任何滑块/拼图/人机验证；
 *    检测到安全验证或选座页立即暂停交由人工接管，进入收银台/支付宝/微信后立即停手并响铃通知。
 */

// 检查无障碍服务是否已启用，未启用时自动跳转系统设置并等待开启
auto.waitFor();

// ==================== 用户配置区 ====================

// 是否启用手机端交互式配置向导（推荐 true）：
// true  = 启动时弹出手机原生选择菜单，支持：
//         1) 一键沿用上次保存的配置；
//         2) 直接从票星球「抢票准备/场次票档页」实时读取真实场次、票档与开售时间，按顺位点选优先级（免打字）；
//         3) 手动弹窗设置时间、场次、票档、张数、实名观演人与演练/正式模式，自动保存到本地。
// false = 跳过向导，直接使用下方硬编码配置（仅在 defaultSellTime 为空时弹窗问开抢时间）
const enableInteractiveConfig = true;

// 【重要】全局演练安全锁：
// true  = 强制安全演练模式（到确认订单页勾完观演人后安全停止，绝不点击「去支付」）
// false = 正式模式（在交互向导中仍可临时切换单次演练；正式开抢到达收银台/支付宝/微信立即停手响铃）
var isDebug = false;

// 启动时是否自动拉起票星球 App：
// false（默认，推荐）= 不强制重启入口，避免冲掉你已停好的目标演出详情页；运行后请直接从多任务切回票星球
const autoLaunchApp = false;

// 默认开抢时间（北京时间 UTC+8）：
// 支持格式："MM-DD HH:mm"、"MM-DD HH:mm:ss"、"YYYY-MM-DD HH:mm"、"YYYY-MM-DD HH:mm:ss"
// 例如："12-11 10:18" 或 "12-11 10:18:00"
// 填 "now" 表示跳过倒计时立即开始（适合在售演练）；留空 "" 则启动时弹窗输入
var defaultSellTime = "";

// 开抢前提前启动底部极速监听的毫秒数（默认 150ms；脚本绝不会误点「抢票准备」，提前启动可覆盖时钟微偏、零延迟捕获翻转首帧）
const preStartAdvanceMs = 150;

// 目标场次关键词优先级（可选，逗号分隔，如 "2027-01-01,2027-01-03"）
// 留空 "" 表示默认使用页面当前已选场次（或在多场次未展开票价时选择首个可售场次）
var targetSessions = "";

// 目标票档关键词优先级（可选，逗号分隔，如 "980元,680元,1280元"；优先精确匹配，再包含匹配，自动跳过缺货/售罄）
// 留空 "" 时：若「抢票准备」已预选好票档则直接下一步；未预选时自动选择页面首个可售票档
var targetTiers = "";

// 购买张数（正整数，默认 1；例如买 2 张改为 2）
var ticketCount = 1;

// 实名观演人/观赛人姓名优先级（可选，逗号分隔，如 "张三,李四"）
// 留空 "" 时：若确认订单页显示「已选 0/N位」，将按顺序自动勾选页面前 N 位实名观演人
var targetViewers = "";

// 到达支付/收银台（或遇到安全验证/选座需人工接管）时是否响铃提醒
const isRingingBell = true;
const RING_DURATION_MS = 10000;
const ALERT_RING_DURATION_MS = 2500;

// 可选 Webhook 通知地址（支持飞书 / 企业微信 / 钉钉机器人；锁单进支付页时自动推送，留空不推送）
const webHookNoticeUrl = "";

// ---------- 可选手动坐标覆盖（默认 0，优先 Flutter 无障碍控件直点，未找到时按实机比例兜底）----------
// vivo X200 Pro (1260x2800) 票星球 v4.71.0 实机实测比例：
//   - 详情页底部主按钮 [155,2545-1260,2727] -> (708, 2636)
//   - SKU 选档后右下角「下一步」[830,2588-1206,2736] -> (1018, 2662)
//   - 确认订单页右下角「去支付」[830,2569-1206,2737] -> (1018, 2653)
const DetailBuyX = 0;
const DetailBuyY = 0;
const DETAIL_BUY_X_RATIO = 0.562;
const DETAIL_BUY_Y_RATIO = 0.941;

const SkuNextX = 0;
const SkuNextY = 0;
const SKU_NEXT_X_RATIO = 0.808;
const SKU_NEXT_Y_RATIO = 0.951;

const OrderPayX = 0;
const OrderPayY = 0;
const ORDER_PAY_X_RATIO = 0.808;
const ORDER_PAY_Y_RATIO = 0.948;

// ---------- 节奏与熔断保护（已做低延迟实机优化）----------
const CLICK_JITTER_PX = 4;
const WAIT_POLL_MS = 10;
const FAST_CONFIRM_STEP_MS = 15;
const ACTION_PACE_MS = 40;
const ACTION_PACE_JITTER_MS = 15;
const CONGESTION_PACE_MS = 140;
const CONGESTION_JITTER_MS = 50;
const MAX_STATE_STEPS = 400;
const MAX_PAY_ATTEMPTS = 120;
// 基于真实墙钟毫秒计时（不再用易漂移的轮询次数）：
// - 明确位于票星球未开抢倒计时页（看到「抢票准备/开售时间」）时最长持续等待 10 分钟，绝不提前退出
// - 位于「抢票提醒/缺货登记/已售罄」页守回流时最长持续守候 30 分钟，绝不在 60 秒提前退出
// - 停留在非票星球或空白过渡页时最长等待 60 秒
const PRE_OPEN_WAIT_TIMEOUT_MS = 10 * 60 * 1000;
const SOLD_OUT_WAIT_TIMEOUT_MS = 30 * 60 * 1000;
const SOLD_OUT_POLL_MS = 120;
const SOLD_OUT_PULL_REFRESH_MS = 4000;
const SOLD_OUT_PULL_REFRESH_JITTER_MS = 2000;
const IDLE_TIMEOUT_MS = 60 * 1000;
const CAPTCHA_WAIT_TIMEOUT_MS = 60000;
const CAPTCHA_POLL_MS = 250;
const MAX_CAPTCHA_ROUNDS = 3;

// ==================== 内部常量与状态 ====================

const DEFAULT_SCREEN_W = 1260;
const DEFAULT_SCREEN_H = 2800;
const BEIJING_OFFSET_MS = 8 * 60 * 60 * 1000;
const PXQ_PACKAGE_NAME = "com.piaoyou.piaoxingqiu";
const EXTERNAL_PAYMENT_PACKAGES = ["com.eg.android.AlipayGphone", "com.tencent.mm"];

const STATE_PAYMENT = "PAYMENT";
const STATE_CAPTCHA = "CAPTCHA";
const STATE_SEAT_SELECTION = "SEAT_SELECTION";
const STATE_CONGESTION = "CONGESTION";
const STATE_ORDER_CONFIRM = "ORDER_CONFIRM";
const STATE_SKU_SELECT = "SKU_SELECT";
const STATE_DETAIL_CTA = "DETAIL_CTA";
const STATE_IDLE = "IDLE";

// State 0: 支付/收银台关键词（排除确认订单页；到达收银台即代表已锁单，立即停手响铃，绝不点击任何支付确认按钮）
const STRONG_PAYMENT_KEYWORDS = ["收银台", "确认支付", "立即支付", "立即付款", "确认付款", "等待付款", "支付剩余时间", "支付订单"];
const PAY_METHOD_REGEX = /^\s*(支付宝|微信支付|支付宝支付|请?选择支付方式)(\s*[（(][^）)]{1,10}[）)])?\s*$/;

// State 1: 安全验证/滑块（严禁绕过，发现即停并交由人工处理；避免使用“点选”这类易与正常文案冲突的宽泛两字词）
const CAPTCHA_KEYWORDS = [
    "安全验证", "拖动滑块", "滑动验证", "拼图验证",
    "人机验证", "请完成验证", "验证一下", "向右滑动", "按住滑块",
    "点选验证", "文字点选", "图形验证", "依次点击"
];

// State 2: 选座页关键词（排除“不支持选座”等说明文案）
const SEAT_SELECTION_KEYWORDS = ["选座购买", "请选择座位", "确认选座", "选座购票"];

// State 3: 拥堵/排队重试与良性弹窗
const CONGESTION_REFRESH_KEYWORDS = ["努力刷新", "再试一次", "重新加载", "重试"];
const CONGESTION_CONTEXT_KEYWORDS = ["前方拥挤", "排队人数", "人太多了", "挤爆了", "网络开小差", "当前排队", "系统繁忙"];
const FORBIDDEN_CONGESTION_KEYWORDS = ["报错", "返回", "取消", "退出"];
const BENIGN_MODAL_KEYWORDS = ["我知道了", "知道了"];

// State 4: 确认订单页（票星球实机按钮为「去支付」，故意不包含「立即支付」以防在收银台误点支付）
const ORDER_PAY_LABELS = ["去支付", "提交订单", "立即提交"];
const ORDER_PAGE_TITLES = ["确认订单", "订单确认", "确认购买"];
const VIEWER_ID_MARKERS = ["身份证", "护照", "港澳", "台湾", "台胞证", "回乡证", "外国人"];
const VIEWER_REQUIRED_REGEX = /^\/(\d+)位/;

// State 5: SKU 场次/票档页
const SKU_NEXT_LABELS = ["下一步", "确定", "确认选票"];
const SKU_SESSION_HEADERS = ["场次", "选择场次"];
const SKU_TIER_HEADERS = ["票价", "票档", "选择票价", "选择票档"];
const UNAVAILABLE_BADGE_KEYWORDS = ["缺票", "缺货", "售罄", "无票", "暂未开售", "已下架", "已结束", "售完"];

// State 6: 详情页开抢 CTA
const DETAIL_CTA_LABELS = ["立即预订", "立即购买", "立即购票", "立即抢票", "特惠购票", "立即抢购"];
const DETAIL_CTA_REGEX = /^\s*(立即预订|立即购买|立即购票|立即抢票|特惠购票|立即抢购)([\s\n¥￥(（][\s\S]*)?$/;
const NEGATIVE_CONTEXT_KEYWORDS = ["不支持", "不可", "暂未", "已结束", "未开售"];

// State 7: 详情页未开抢/倒计时标识
const PRE_OPEN_BUTTON_LABELS = ["抢票准备", "即将开售", "即将开抢", "暂未开售", "预约抢票", "已预约", "添加提醒", "已提醒"];
const PRE_OPEN_TIME_REGEX = /^\s*(\d{1,2})[.\-月](\d{1,2})日?\s+(\d{1,2}:\d{2})\s*(开售|开抢)\s*$/;
const SOLD_OUT_BUTTON_LABELS = ["抢票提醒", "已设提醒", "开票提醒", "缺票登记", "提交缺票登记", "已提交缺票登记", "缺货登记", "已售罄", "暂无余票", "缺货中", "已下架", "已结束"];
const CONFIG_STORAGE_NAME = "pxq_go_config_v1";
// 多票档优先级顺延阈值：当前票档连续点击「下一步」达到此次数仍未进订单页时，自动顺延尝试下一志愿票档（约 450ms）
const SKU_NEXT_RETRIES_BEFORE_FALLBACK = 7;
// 校时单次网络请求硬超时（毫秒），防止临近开抢时网络抖动卡死倒计时
const TIME_SYNC_HARD_TIMEOUT_MS = 1800;

var OWN_PACKAGE_NAME = "";
try {
    OWN_PACKAGE_NAME = String(context.getPackageName() || "");
} catch (e) {
    OWN_PACKAGE_NAME = "";
}

var cachedScreenSize = null;
var isRunning = true;
var activeMediaPlayers = [];

events.on("exit", function () {
    cleanupAll();
});

main();

// ==================== 主流程 ====================

function main() {
    var screen = getScreenSize();

    try {
        // 0. 悬浮窗权限前置检查：避免刚重装 AutoX.js 未开悬浮窗时弹向导直接报 Bad window token 闪退
        if (enableInteractiveConfig && typeof android !== "undefined" && android && android.provider && android.provider.Settings &&
            typeof android.provider.Settings.canDrawOverlays === "function") {
            try {
                if (!android.provider.Settings.canDrawOverlays(context)) {
                    if (typeof toastLog === "function") {
                        toastLog("请先在系统设置中给 AutoX.js 开启「悬浮窗」和「后台弹出界面」权限后再运行！");
                    }
                    return;
                }
            } catch (oe) {
                // ignore
            }
        }

        // 1. 先完成手机端交互式配置（在打开悬浮控制台前弹窗，避免悬浮窗遮挡选项）
        var runtimeCfg = resolveRuntimeConfig();
        if (!runtimeCfg) {
            return;
        }
        applyRuntimeConfig(runtimeCfg);

        openConsole();
        console.setTitle("票星球 go!", "#ff11ee00", 30);
        dockConsoleTopLeft(screen);
        // 倒计时与抢票期间保持亮屏（最多 30 分钟，退出时在 cleanupAll 中自动恢复）
        keepScreenAwakeSafe(30 * 60 * 1000);

        if (autoLaunchApp) {
            try {
                app.launchApp("票星球");
            } catch (e) {
                console.warn("自动拉起票星球失败，请通过多任务切回票星球：" + formatErr(e));
            }
        }

        var detailPoint = getProportionalPoint(DetailBuyX, DetailBuyY, DETAIL_BUY_X_RATIO, DETAIL_BUY_Y_RATIO, screen.w, screen.h);
        var skuPoint = getProportionalPoint(SkuNextX, SkuNextY, SKU_NEXT_X_RATIO, SKU_NEXT_Y_RATIO, screen.w, screen.h);
        var orderPoint = getProportionalPoint(OrderPayX, OrderPayY, ORDER_PAY_X_RATIO, ORDER_PAY_Y_RATIO, screen.w, screen.h);

        console.log("========== 票星球卡点抢票脚本启动 ==========");
        console.log("设备分辨率: " + screen.w + "x" + screen.h + " | 演练模式(isDebug): " + isDebug);
        if (runtimeCfg.eventTitle) {
            console.log("目标演出: " + runtimeCfg.eventTitle);
        }
        console.log("配置 -> 场次:" + (targetSessions || "默认/首个可售") +
            " | 票档顺位:" + (targetTiers || "预选/首个可售") +
            " | 张数:" + getSafeTicketCount() +
            " | 观演人:" + (targetViewers || "自动补齐前N位"));
        console.log("请通过手机多任务切回【票星球】目标演出详情页（控制台已尽量停靠左上角）...");

        if (isDebug) {
            console.log("【安全演练模式 isDebug=true】将完成详情页 -> 选档/张数 -> 确认订单页观演人勾选，在「去支付」前安全停止！");
        }

        var sellInput = runtimeCfg.sellTime;
        if (sellInput === null || typeof sellInput === "undefined") {
            sellInput = resolveSellTimeInput();
            if (sellInput === null) {
                return;
            }
        }

        var timeOffset = 0;
        if (!isImmediateStartInput(sellInput)) {
            timeOffset = syncServerTimeOffset(3, 0);
            var parsedTimestamp = parseSellTimestamp(sellInput, Date.now() + timeOffset);
            if (isNaN(parsedTimestamp)) {
                console.error("开抢时间解析失败：" + sellInput);
                return;
            }
            var advanceMs = (typeof preStartAdvanceMs === "number" && !isNaN(preStartAdvanceMs) && preStartAdvanceMs >= 0)
                ? preStartAdvanceMs
                : 45;
            var startTimestamp = parsedTimestamp - advanceMs;
            console.log("目标开抢时间(UTC+8)：" + convertToTime(parsedTimestamp));
            console.log("实际触发时间(提前 " + advanceMs + "ms)：" + convertToTime(startTimestamp));
            console.log("倒计时等待中，请立即切回票星球目标演出详情页保持亮屏（脚本会实时校验并播报当前页面是否就绪）...");

            timeOffset = waitUntilStart(startTimestamp, timeOffset, runtimeCfg.eventTitle || "");
            if (!isRunning) {
                return;
            }
        } else {
            console.log("已选择立即开始模式，跳过倒计时直接进入抢票状态机！");
        }

        console.log("开始执行票星球抢票状态机！当前校准时间(UTC+8)：" + convertToTime(Date.now() + timeOffset));
        var fallbackPoints = {
            detail: detailPoint,
            sku: skuPoint,
            order: orderPoint
        };
        var result = runBookingStateMachine(fallbackPoints);
        console.log("票星球状态机结束，结果：" + result + "，时间(UTC+8)：" + convertToTime(Date.now() + timeOffset));
    } catch (e) {
        console.error("脚本运行发生异常：" + formatErr(e));
    } finally {
        cleanupAll();
    }
}

// ==================== 手机端交互式配置向导与实时页面抓档 ====================

function buildDefaultConfig() {
    return {
        eventTitle: "",
        sellTime: defaultSellTime || (isDebug ? "now" : ""),
        sessions: targetSessions || "",
        tiers: targetTiers || "",
        count: getSafeTicketCount(),
        viewers: targetViewers || "",
        dryRun: Boolean(isDebug)
    };
}

function stripCardStatusBadges(rawLabel) {
    if (rawLabel == null) {
        return "";
    }
    var badgeLines = [
        "缺票登记", "已提交缺票登记", "提交缺票登记", "缺货登记", "缺货中", "缺货", "缺票",
        "已售罄", "售罄", "无票", "售完", "暂未开售", "即将抢票", "即将开售",
        "预订中", "预售中", "已下架", "已结束"
    ];
    var lines = String(rawLabel).split(/[\r\n]+/);
    var kept = [];
    for (var i = 0; i < lines.length; i++) {
        var line = lines[i].trim();
        if (!line) {
            continue;
        }
        var isBadge = false;
        for (var b = 0; b < badgeLines.length; b++) {
            if (line === badgeLines[b]) {
                isBadge = true;
                break;
            }
        }
        if (!isBadge) {
            kept.push(line);
        }
    }
    var cleaned = kept.join(" ").trim();
    for (var k = 0; k < badgeLines.length; k++) {
        var suffix = badgeLines[k];
        if (cleaned.length > suffix.length && cleaned.indexOf(suffix, cleaned.length - suffix.length) !== -1) {
            cleaned = cleaned.slice(0, cleaned.length - suffix.length).trim();
        }
    }
    return cleaned || String(rawLabel).trim();
}

function sanitizePriorityCsv(csv) {
    var parts = splitNonEmpty(csv);
    var out = [];
    for (var i = 0; i < parts.length; i++) {
        var cleaned = stripCardStatusBadges(parts[i]);
        if (cleaned && out.indexOf(cleaned) === -1) {
            out.push(cleaned);
        }
    }
    return out.join(",");
}

function loadSavedConfig() {
    try {
        if (typeof storages === "undefined" || !storages || typeof storages.create !== "function") {
            return null;
        }
        var store = storages.create(CONFIG_STORAGE_NAME);
        var raw = store.get("lastConfig", "");
        if (!raw) {
            return null;
        }
        var parsed = JSON.parse(String(raw));
        if (parsed && typeof parsed === "object") {
            if (typeof parsed.sessions === "string") {
                parsed.sessions = sanitizePriorityCsv(parsed.sessions);
            }
            if (typeof parsed.tiers === "string") {
                parsed.tiers = sanitizePriorityCsv(parsed.tiers);
            }
            return parsed;
        }
    } catch (e) {
        // ignore corrupt storage
    }
    return null;
}

function saveConfigToStorage(cfg) {
    try {
        if (typeof storages === "undefined" || !storages || typeof storages.create !== "function") {
            return;
        }
        var store = storages.create(CONFIG_STORAGE_NAME);
        store.put("lastConfig", JSON.stringify(cfg));
    } catch (e) {
        // ignore storage error
    }
}

function clearSavedConfig() {
    try {
        if (typeof storages !== "undefined" && storages && typeof storages.create === "function") {
            storages.create(CONFIG_STORAGE_NAME).remove("lastConfig");
        }
    } catch (e) {
        // ignore
    }
}

function loadCachedViewers() {
    try {
        if (typeof storages === "undefined" || !storages || typeof storages.create !== "function") {
            return [];
        }
        var raw = storages.create(CONFIG_STORAGE_NAME).get("cachedViewers", "");
        if (!raw) {
            return [];
        }
        var arr = JSON.parse(String(raw));
        if (arr && arr.length > 0) {
            return arr;
        }
    } catch (e) {
        // ignore
    }
    return [];
}

function saveCachedViewers(names) {
    try {
        if (!names || !names.length) {
            return;
        }
        if (typeof storages === "undefined" || !storages || typeof storages.create !== "function") {
            return;
        }
        var merged = loadCachedViewers();
        for (var i = 0; i < names.length; i++) {
            var n = String(names[i] || "").trim();
            if (n && merged.indexOf(n) === -1) {
                merged.push(n);
            }
        }
        storages.create(CONFIG_STORAGE_NAME).put("cachedViewers", JSON.stringify(merged));
    } catch (e) {
        // ignore
    }
}

function isLikelyViewerName(str) {
    if (!str) {
        return false;
    }
    var s = String(str).trim();
    if (s.length < 2 || s.length > 16) {
        return false;
    }
    if (/\d/.test(s)) {
        return false;
    }
    var forbidden = [
        "实名观演人", "实名观赛人", "观演人", "观赛人", "常用观演人", "新增观演人", "添加观演人",
        "身份证", "护照", "港澳", "台湾", "台胞证", "回乡证", "确认订单", "去支付",
        "修改", "新增", "添加", "删除", "编辑", "默认", "已选", "电子票", "优惠券", "权益卡",
        "支持有条件退", "发票说明", "订单总额", "应付金额", "暂无可用"
    ];
    for (var i = 0; i < forbidden.length; i++) {
        if (s === forbidden[i] || s.indexOf(forbidden[i]) !== -1) {
            return false;
        }
    }
    return /^[\u4e00-\u9fa5·•A-Za-z\s]{2,16}$/.test(s);
}

/**
 * 从票星球任意含实名观演人的页面（如「我的->常用观演人」「抢票准备->观演人」或「确认订单页」）提取观演人姓名列表
 * 同时兼容：1) 姓名+证件号合并在同一节点（如 "张三\n身份证 140***0036"）；2) 姓名与证件号分属上下相邻节点
 */
function extractViewersFromSnapshot(snapshot) {
    var names = [];
    if (!snapshot || !snapshot.items || snapshot.items.length === 0) {
        return names;
    }
    var maskedIdRe = /\d{2,6}\*{3,}\d{2,4}/;
    var items = snapshot.items;

    function pushName(raw) {
        var cleaned = String(raw || "").replace(/（.*?）|\(.*?\)/g, "").trim();
        // 去掉常见尾部标签（如 "张三 默认" / "张三 本人"）
        cleaned = cleaned.replace(/\s+(默认|本人|已实名)$/, "").trim();
        if (isLikelyViewerName(cleaned) && names.indexOf(cleaned) === -1) {
            names.push(cleaned);
        }
    }

    for (var i = 0; i < items.length; i++) {
        var it = items[i];
        var lb = it.label || "";
        if (!lb) {
            continue;
        }
        var hasIdSignal = containsAnyKeyword(lb, VIEWER_ID_MARKERS) || maskedIdRe.test(lb);
        if (!hasIdSignal) {
            continue;
        }

        // 情况 A：单节点多行合并（如确认订单页 "姓名\n身份证 140***0036"）
        var lines = lb.split(/[\r\n]+/);
        if (lines.length >= 2 && isLikelyViewerName(lines[0])) {
            pushName(lines[0]);
            continue;
        }

        // 情况 B：姓名与证件号分属两个独立节点，向上/左查找最近的姓名节点
        var bestName = null;
        var bestDist = Infinity;
        for (var j = 0; j < items.length; j++) {
            if (j === i) {
                continue;
            }
            var cand = items[j];
            if (!cand.label || cand.label.indexOf("\n") !== -1) {
                continue;
            }
            if (!isLikelyViewerName(cand.label)) {
                continue;
            }
            var dy = it.bounds.top - cand.bounds.bottom;
            var sameCardY = (dy >= -30 && dy <= 110);
            var alignedX = Math.abs(cand.bounds.left - it.bounds.left) <= 180;
            if (sameCardY && alignedX) {
                var dist = Math.abs(dy) + Math.abs(cand.bounds.left - it.bounds.left) * 0.2;
                if (dist < bestDist) {
                    bestDist = dist;
                    bestName = cand.label;
                }
            }
        }
        if (bestName) {
            pushName(bestName);
        }
    }
    return names;
}

/**
 * 等待用户切到票星球「我的 -> 观演人」或任意实名演出订单页，自动读取全部观演人姓名并缓存
 */
function captureLiveViewersFromPiaoXingQiu() {
    if (typeof toastLog === "function") {
        toastLog("请切到票星球【我的 -> 常用观演人】或任意实名订单页，读取到后会自动返回点选...");
    } else if (typeof toast === "function") {
        toast("请切到票星球「观演人列表」页面，读取后自动返回");
    }

    var deadline = Date.now() + 45000;
    while (isRunning && Date.now() < deadline) {
        var snap = capturePxqSnapshot();
        if (snap.pkg === PXQ_PACKAGE_NAME) {
            var found = extractViewersFromSnapshot(snap);
            if (found.length > 0) {
                saveCachedViewers(found);
                vibrateSafe(160);
                if (typeof toast === "function") {
                    toast("已读取到 " + found.length + " 位观演人！正在返回点选...");
                }
                bringSelfToForeground();
                sleep(350);
                return found;
            }
        }
        sleep(300);
    }

    bringSelfToForeground();
    sleep(300);
    alert("45 秒内未检测到票星球观演人列表（请确认页面中显示了含身份证/证件号的观演人条目），可改用自动勾选或手动输入。");
    return [];
}

function chooseViewersInteractive(currentViewersCsv, desiredCount) {
    var cached = loadCachedViewers();
    var existingNames = splitNonEmpty(currentViewersCsv);
    for (var e = 0; e < existingNames.length; e++) {
        if (cached.indexOf(existingNames[e]) === -1) {
            cached.push(existingNames[e]);
        }
    }

    while (isRunning) {
        var curDisplay = currentViewersCsv
            ? currentViewersCsv.replace(/,/g, " > ")
            : ("自动勾选订单页前 " + desiredCount + " 位");
        var title = "请选择【实名观演人】设置（需 " + desiredCount + " 位）\n当前：" + curDisplay;
        var menu = [];
        var actions = [];

        menu.push("✅ 自动勾选订单页前 " + desiredCount + " 位（免选，最省事）");
        actions.push("auto");

        if (cached.length > 0) {
            menu.push("👥 直接从已读取的观演人列表点选（共 " + cached.length + " 位）");
            actions.push("pick_cached");
        }

        menu.push("📡 从票星球页面实时读取观演人列表（免打字点选）");
        actions.push("live_read");

        menu.push("✍️ 手动输入观演人姓名");
        actions.push("manual");

        var idx = dialogs.select(title, menu);
        if (idx < 0) {
            return null;
        }
        var act = actions[idx];
        if (act === "auto") {
            return "";
        }
        if (act === "pick_cached") {
            var opts = [];
            for (var i = 0; i < cached.length; i++) {
                opts.push({ label: cached[i], unavailable: false });
            }
            var pickedCached = pickOrderedPriorityDialog("实名观演人", opts, currentViewersCsv);
            if (pickedCached === null) {
                continue;
            }
            return pickedCached;
        }
        if (act === "live_read") {
            var liveNames = captureLiveViewersFromPiaoXingQiu();
            if (liveNames.length > 0) {
                for (var k = 0; k < liveNames.length; k++) {
                    if (cached.indexOf(liveNames[k]) === -1) {
                        cached.push(liveNames[k]);
                    }
                }
                var liveOpts = [];
                for (var m = 0; m < cached.length; m++) {
                    liveOpts.push({ label: cached[m], unavailable: false });
                }
                var pickedLive = pickOrderedPriorityDialog("实名观演人", liveOpts, currentViewersCsv);
                if (pickedLive === null) {
                    continue;
                }
                return pickedLive;
            }
            continue;
        }
        if (act === "manual") {
            var manualRes = rawInput("请输入实名观演人姓名（多人用逗号分隔；留空=自动勾选前 " + desiredCount + " 位）", currentViewersCsv);
            if (manualRes === null) {
                continue;
            }
            var trimmed = String(manualRes).trim();
            if (trimmed) {
                saveCachedViewers(splitNonEmpty(trimmed));
            }
            return trimmed;
        }
    }
    return null;
}

function formatConfigSummary(cfg) {
    if (!cfg) {
        return "";
    }
    var lines = [];
    lines.push((isDebug || cfg.dryRun) ? "【🧪 安全演练模式（不点去支付）】" : "【🔥 正式抢票模式（到收银台停手响铃）】");
    if (cfg.eventTitle) {
        lines.push("演出：" + cfg.eventTitle);
    }
    lines.push("时间：" + (isImmediateStartInput(cfg.sellTime) ? "立即开始(now)" : cfg.sellTime));
    lines.push("场次：" + (cfg.sessions ? cfg.sessions.replace(/,/g, " > ") : "默认/首个可售"));
    lines.push("票档：" + (cfg.tiers ? cfg.tiers.replace(/,/g, " > ") : "预选/首个可售"));
    lines.push("张数：" + (cfg.count || 1) + " 张");
    lines.push("观演人：" + (cfg.viewers || "自动勾选订单页前N位"));
    return lines.join("\n");
}

function applyRuntimeConfig(cfg) {
    if (!cfg) {
        return;
    }
    if (typeof cfg.sessions === "string") {
        targetSessions = sanitizePriorityCsv(cfg.sessions);
    }
    if (typeof cfg.tiers === "string") {
        targetTiers = sanitizePriorityCsv(cfg.tiers);
    }
    if (cfg.count != null) {
        var n = parseInt(cfg.count, 10);
        if (!isNaN(n) && n >= 1 && n <= 10) {
            ticketCount = n;
        }
    }
    if (typeof cfg.viewers === "string") {
        targetViewers = cfg.viewers;
    }
    // 若文件顶部硬锁 isDebug = true，始终保持安全演练模式
    if (!isDebug && typeof cfg.dryRun === "boolean") {
        isDebug = cfg.dryRun;
    }
}

/**
 * 从票星球 SKU / 抢票准备页快照中提取真实演出标题、场次列表、票档列表与开售时间
 */
function extractOptionsFromSkuSnapshot(snapshot) {
    var result = {
        eventTitle: "",
        sellTime: "",
        sessions: [],
        tiers: []
    };
    if (!snapshot || !snapshot.items || snapshot.items.length === 0) {
        return result;
    }

    // 1. 提取演出标题（位于顶部 y < 320，含【或较长文案）
    for (var t = 0; t < snapshot.items.length; t++) {
        var topItem = snapshot.items[t];
        if (!topItem.clickable && topItem.cy < 320 && topItem.label && topItem.label.length >= 6) {
            if (!result.eventTitle || topItem.label.indexOf("【") !== -1) {
                result.eventTitle = topItem.label;
                if (topItem.label.indexOf("【") !== -1) {
                    break;
                }
            }
        }
    }

    // 2. 提取开售时间（例如 "12.11 10:18 开售" -> "12-11 10:18:00"）
    for (var s = 0; s < snapshot.items.length; s++) {
        var m = PRE_OPEN_TIME_REGEX.exec(snapshot.items[s].label || "");
        if (m) {
            result.sellTime = padZero(parseInt(m[1], 10), 2) + "-" + padZero(parseInt(m[2], 10), 2) + " " + m[3] + ":00";
            break;
        }
    }

    // 3. 提取全部场次（剥离角标状态词，同时保留是否暂未开售/缺票状态供菜单展示）
    var sessionHeader = findFirstMatchingNode(snapshot, SKU_SESSION_HEADERS, true);
    var tierHeader = findFirstMatchingNode(snapshot, SKU_TIER_HEADERS, true);
    if (sessionHeader) {
        var sMinY = sessionHeader.bounds.bottom - 5;
        var sMaxY = tierHeader ? tierHeader.bounds.top : Math.round(snapshot.screen.h * 0.78);
        var seenSess = {};
        for (var i = 0; i < snapshot.items.length; i++) {
            var si = snapshot.items[i];
            if (!si.clickable || !si.label || si.cy < sMinY || si.cy > sMaxY) {
                continue;
            }
            var cleanSessLabel = stripCardStatusBadges(si.label);
            if (!cleanSessLabel || si.w < 120 || si.h < 60 || si.h > 360 || seenSess[cleanSessLabel]) {
                continue;
            }
            seenSess[cleanSessLabel] = true;
            result.sessions.push({
                label: cleanSessLabel,
                unavailable: isCardUnavailable(snapshot, si)
            });
        }
    }

    // 4. 提取全部票档（自动剥离合并在同一节点内的「缺票登记 / 售罄」等角标行，避免开售有票时匹配不上！）
    if (tierHeader) {
        var qtyHeader = findFirstMatchingNode(snapshot, ["数量"], true);
        var tMinY = tierHeader.bounds.bottom - 5;
        var tMaxY = qtyHeader ? qtyHeader.bounds.top : Math.round(snapshot.screen.h * 0.82);
        var seenTier = {};
        for (var j = 0; j < snapshot.items.length; j++) {
            var ti = snapshot.items[j];
            if (!ti.clickable || !ti.label || ti.cy < tMinY || ti.cy > tMaxY) {
                continue;
            }
            if (ti.w < 100 || ti.h < 60 || ti.h > 360 || ti.label === "明细" || ti.label === "下一步" || ti.label === "抢票准备") {
                continue;
            }
            var cleanTierLabel = stripCardStatusBadges(ti.label);
            if (!cleanTierLabel || seenTier[cleanTierLabel]) {
                continue;
            }
            seenTier[cleanTierLabel] = true;
            result.tiers.push({
                label: cleanTierLabel,
                unavailable: isCardUnavailable(snapshot, ti)
            });
        }
    }
    return result;
}

/**
 * 等待用户切到票星球「抢票准备 / 场次票档页」并自动抓取真实场次、票档与开售时间
 */
function captureLiveOptionsFromPiaoXingQiu() {
    if (typeof toastLog === "function") {
        toastLog("请从多任务切到票星球【场次/票档页】（或点演出底部「抢票准备」），正在等待读取...");
    } else if (typeof toast === "function") {
        toast("请切到票星球「抢票准备/票档页」，读取到后会自动返回选择");
    }

    var deadline = Date.now() + 45000;
    var bestPartial = null;
    while (isRunning && Date.now() < deadline) {
        var snap = capturePxqSnapshot();
        if (snap.pkg === PXQ_PACKAGE_NAME) {
            var extracted = extractOptionsFromSkuSnapshot(snap);
            if (extracted.tiers.length > 0) {
                vibrateSafe(160);
                if (typeof toast === "function") {
                    toast("已读取 " + extracted.sessions.length + " 个场次、" + extracted.tiers.length + " 个票档！正在返回选择...");
                }
                bringSelfToForeground();
                sleep(350);
                return extracted;
            }
            if (extracted.sessions.length > 0) {
                bestPartial = extracted;
            }
        }
        sleep(300);
    }

    bringSelfToForeground();
    sleep(300);
    if (bestPartial && bestPartial.sessions.length > 0) {
        alert("只读取到了场次列表，未看到票价区（多场次演出请先点选一场并向下滑出「票价」后再试）；接下来可手动输入票档或重新读取。");
        return bestPartial;
    }
    alert("45 秒内未检测到票星球「场次/票档」页面，将转为手动输入配置。");
    return null;
}

function bringSelfToForeground() {
    try {
        if (OWN_PACKAGE_NAME && typeof app !== "undefined" && typeof app.launchPackage === "function") {
            app.launchPackage(OWN_PACKAGE_NAME);
        }
    } catch (e) {
        // ignore
    }
}

/**
 * 手机原生「按顺位点选优先级」选择器：
 * 每点击一个选项就依次排入第 1、第 2、第 3 志愿，既免打字又严格保留先后优先级
 */
function pickOrderedPriorityDialog(itemTypeName, optionObjects, currentCsv) {
    var picked = [];
    // 若已有历史配置且存在于当前选项中，默认带入（或保留原顺序方便直接点完成）
    var prevList = splitNonEmpty(currentCsv);
    for (var p = 0; p < prevList.length; p++) {
        for (var o = 0; o < optionObjects.length; o++) {
            if (optionObjects[o].label === prevList[p] && picked.indexOf(prevList[p]) === -1) {
                picked.push(prevList[p]);
            }
        }
    }

    while (isRunning) {
        var remaining = [];
        for (var i = 0; i < optionObjects.length; i++) {
            if (picked.indexOf(optionObjects[i].label) === -1) {
                remaining.push(optionObjects[i]);
            }
        }

        var statusLine = picked.length > 0
            ? ("当前顺位：" + picked.join(" > "))
            : "当前未选（直接点完成 = 沿用预选/首个可售）";
        var title = "请按优先级依次点选【" + itemTypeName + "】\n" + statusLine;

        var menu = [];
        var actions = [];

        menu.push("✅ 完成选择" + (picked.length > 0 ? ("（已选 " + picked.length + " 项）") : "（留空不限）"));
        actions.push({ type: "done" });

        if (picked.length > 0) {
            menu.push("↩️ 撤销最后一个（" + picked[picked.length - 1] + "）");
            actions.push({ type: "undo" });
            menu.push("🔄 清空重选");
            actions.push({ type: "clear" });
        }

        menu.push("✍️ 改用手动输入关键词");
        actions.push({ type: "manual" });

        for (var r = 0; r < remaining.length; r++) {
            var opt = remaining[r];
            var tag = opt.unavailable ? " [暂未开售/缺货]" : "";
            menu.push("第" + (picked.length + 1) + "顺位：" + opt.label + tag);
            actions.push({ type: "pick", label: opt.label });
        }

        var idx = dialogs.select(title, menu);
        if (idx < 0) {
            return null; // 用户取消
        }
        var act = actions[idx];
        if (!act) {
            continue;
        }
        if (act.type === "done") {
            return picked.join(",");
        }
        if (act.type === "undo") {
            picked.pop();
            continue;
        }
        if (act.type === "clear") {
            picked = [];
            continue;
        }
        if (act.type === "manual") {
            var manualRes = rawInput("请输入目标" + itemTypeName + "关键词（逗号分隔表示优先级，留空=默认）", picked.join(",") || currentCsv || "");
            if (manualRes === null) {
                return null;
            }
            return String(manualRes).trim();
        }
        if (act.type === "pick") {
            picked.push(act.label);
        }
    }
    return null;
}

function runConfigWizard(baseCfg, liveOptions) {
    var cfg = {
        eventTitle: (liveOptions && liveOptions.eventTitle) ? liveOptions.eventTitle : (baseCfg.eventTitle || ""),
        sellTime: (liveOptions && liveOptions.sellTime) ? liveOptions.sellTime : (baseCfg.sellTime || ""),
        sessions: baseCfg.sessions || "",
        tiers: baseCfg.tiers || "",
        count: baseCfg.count || 1,
        viewers: baseCfg.viewers || "",
        dryRun: isDebug ? true : Boolean(baseCfg.dryRun)
    };

    // 1. 选择目标场次（有实时页面列表 -> 点选顺位；否则手动输入）
    if (liveOptions && liveOptions.sessions && liveOptions.sessions.length > 0) {
        var pickedSessions = pickOrderedPriorityDialog("场次", liveOptions.sessions, cfg.sessions);
        if (pickedSessions === null) {
            return null;
        }
        cfg.sessions = pickedSessions;
    } else {
        var sessInput = rawInput("1/5 目标场次关键词（逗号分隔优先级，如 2027-01-01；留空=默认/首个可售）", cfg.sessions);
        if (sessInput === null) {
            return null;
        }
        cfg.sessions = String(sessInput).trim();
    }

    // 2. 选择目标票档优先级（有实时页面列表 -> 按顺位点选；否则手动输入）
    if (liveOptions && liveOptions.tiers && liveOptions.tiers.length > 0) {
        var pickedTiers = pickOrderedPriorityDialog("票档", liveOptions.tiers, cfg.tiers);
        if (pickedTiers === null) {
            return null;
        }
        cfg.tiers = pickedTiers;
    } else {
        var tierInput = rawInput("2/5 目标票档优先级（逗号分隔，如 980元,680元,1280元；留空=预选/首个可售）", cfg.tiers);
        if (tierInput === null) {
            return null;
        }
        cfg.tiers = String(tierInput).trim();
    }

    // 3. 选择购买张数（原生单选，无需打字）
    var countMenu = ["1 张", "2 张", "3 张", "4 张", "5 张", "6 张"];
    var countIdx = dialogs.select("请选择购买张数（当前：" + cfg.count + " 张）", countMenu);
    if (countIdx < 0) {
        return null;
    }
    cfg.count = countIdx + 1;

    // 4. 实名观演人选择（支持一键自动勾选前N位 / 从票星球实时读取并按顺位点选 / 从本地缓存点选 / 手动输入）
    var chosenViewers = chooseViewersInteractive(cfg.viewers, cfg.count);
    if (chosenViewers === null) {
        return null;
    }
    cfg.viewers = chosenViewers;

    // 5. 选择开抢时间（如从页面抓到 "12.11 10:18 开售" 已自动预填！）
    while (isRunning) {
        var timeHint = cfg.sellTime || (cfg.dryRun ? "now" : "");
        var timeInput = rawInput("请输入开抢时间（如 12-11 10:18:00；输入 now 或留空立即开始）", timeHint);
        if (timeInput === null) {
            return null;
        }
        var trimmedTime = String(timeInput).trim();
        if (isImmediateStartInput(trimmedTime)) {
            cfg.sellTime = "now";
            break;
        }
        if (!isValidSellTimeFormat(trimmedTime) || isNaN(parseSellTimestamp(trimmedTime, Date.now()))) {
            alert("时间格式无效！请输入如 12-11 10:18 或 12-11 10:18:00，或输入 now 立即开始。");
            continue;
        }
        cfg.sellTime = trimmedTime;
        break;
    }

    // 6. 选择运行模式（若脚本顶部硬锁 isDebug = true 则强制演练模式）
    if (isDebug) {
        cfg.dryRun = true;
    } else {
        var modeIdx = dialogs.select("请选择本次运行模式", [
            "🔥 正式抢票模式（到收银台/支付宝微信立即停手响铃，绝不付款）",
            "🧪 安全演练模式（选完观演人后停在确认订单页，不点去支付）"
        ]);
        if (modeIdx < 0) {
            return null;
        }
        cfg.dryRun = (modeIdx === 1);
    }

    saveConfigToStorage(cfg);
    return cfg;
}

function resolveRuntimeConfig() {
    var baseCfg = buildDefaultConfig();
    if (!enableInteractiveConfig || typeof dialogs === "undefined" || !dialogs || typeof dialogs.select !== "function") {
        return baseCfg;
    }

    while (isRunning) {
        var saved = loadSavedConfig();
        var title = saved
            ? ("票星球抢票助手（已保存上次配置）\n" + formatConfigSummary(saved))
            : "票星球抢票助手 - 请选择配置方式";

        var menu = [];
        var actions = [];
        if (saved) {
            menu.push("🚀 沿用上次配置直接开始");
            actions.push("use_saved");
        }
        menu.push("📡 从票星球页面读取真实场次/票档（免打字按顺位点选）");
        actions.push("live_pick");
        menu.push("⚙️ 手动弹窗配置 / 修改参数");
        actions.push("manual_wizard");
        if (saved) {
            menu.push("🗑️ 清除已保存配置");
            actions.push("clear_saved");
        }

        var idx = dialogs.select(title, menu);
        if (idx < 0) {
            return null;
        }
        var action = actions[idx];
        if (action === "use_saved") {
            return saved;
        }
        if (action === "clear_saved") {
            clearSavedConfig();
            continue;
        }
        if (action === "live_pick") {
            var liveOpts = captureLiveOptionsFromPiaoXingQiu();
            var pickedCfg = runConfigWizard(saved || baseCfg, liveOpts);
            if (!pickedCfg) {
                return null;
            }
            var okLive = dialogs.confirm("确认抢票配置并开始？", formatConfigSummary(pickedCfg));
            if (okLive) {
                return pickedCfg;
            }
            continue;
        }
        if (action === "manual_wizard") {
            var manualCfg = runConfigWizard(saved || baseCfg, null);
            if (!manualCfg) {
                return null;
            }
            var okManual = dialogs.confirm("确认抢票配置并开始？", formatConfigSummary(manualCfg));
            if (okManual) {
                return manualCfg;
            }
            continue;
        }
    }
    return null;
}

// ==================== 核心状态机 ====================

function runBookingStateMachine(fallbackPoints) {
    var sessionPriority = splitNonEmpty(targetSessions);
    var tierPriority = splitNonEmpty(targetTiers);
    var viewerPriority = splitNonEmpty(targetViewers);
    var desiredCount = getSafeTicketCount();

    var stateSteps = 0;
    var payAttempts = 0;
    var detailClicks = 0;
    var skuNextClicks = 0;
    var congestionClicks = 0;
    var consecutiveIdlePolls = 0;
    var captchaRounds = 0;

    var sessionSelected = false;
    var tierSelected = false;
    var currentTierLabel = "";
    var triedTierLabels = {};
    var nextRetriesOnCurrentTier = 0;
    var skuScrollAttempts = 0;
    var skuEmptyTierCount = 0;
    var consecutiveSoldOutBacks = 0;
    var nextSoldOutRefreshAt = 0;
    var lastObservedQty = 0;
    var stalledQtyPlusCount = 0;
    var qtyAdjustmentDone = false;
    var attemptedViewerKeys = {};
    var lastDumpedStage = "";
    var lastWasPreOpen = false;
    var idleStartedAt = 0;
    var preOpenStartedAt = 0;
    var soldOutStartedAt = 0;
    var lastIdleLogAt = 0;
    var cachedScreen = getScreenSize();

    while (isRunning && stateSteps < MAX_STATE_STEPS) {
        // 处于倒计时未开抢等待态时，启用仅扫描底部 22% 区域的极速探针（约 3ms/轮，比全屏快 5~6 倍）
        if (lastWasPreOpen) {
            var fastCta = probeBottomDetailCtaFast(cachedScreen);
            if (fastCta === "still_preopen") {
                consecutiveIdlePolls++;
                var nowPre = Date.now();
                if (!preOpenStartedAt) {
                    preOpenStartedAt = nowPre;
                }
                if (nowPre - lastIdleLogAt >= 10000) {
                    lastIdleLogAt = nowPre;
                    var waitedSec = Math.floor((nowPre - preOpenStartedAt) / 1000);
                    console.log("极速监听开抢翻转中...（已持续等待 " + waitedSec + " 秒，按钮一翻转立即点击）");
                }
                if (nowPre - preOpenStartedAt >= PRE_OPEN_WAIT_TIMEOUT_MS) {
                    console.warn("在未开抢页等待超过 " + Math.round(PRE_OPEN_WAIT_TIMEOUT_MS / 60000) + " 分钟仍未开售，已安全停止！");
                    return "preopen_wait_timeout";
                }
                sleep(WAIT_POLL_MS);
                continue;
            }
            if (fastCta && fastCta !== "sku_opened" && fastCta.node) {
                lastWasPreOpen = false;
                consecutiveIdlePolls = 0;
                idleStartedAt = 0;
                preOpenStartedAt = 0;
                sessionSelected = false;
                tierSelected = false;
                currentTierLabel = "";
                triedTierLabels = {};
                nextRetriesOnCurrentTier = 0;
                skuScrollAttempts = 0;
                qtyAdjustmentDone = false;
                lastObservedQty = 0;
                stalledQtyPlusCount = 0;

                var fastMode = clickWidgetSmart(fastCta.node);
                stateSteps++;
                detailClicks++;
                console.log("【极速捕获开抢】点击「" + fastCta.label + "」（方式：" + (fastMode || "none") + "）");
                sleep(paceWithJitter(ACTION_PACE_MS, ACTION_PACE_JITTER_MS));
                continue;
            }
            // fastCta === "sku_opened"（票档准备页已翻转为「下一步」）或页面切换：立刻交由完整状态机执行
            lastWasPreOpen = false;
        }

        var snapshot = capturePxqSnapshot(cachedScreen);
        var detected = detectCurrentState(snapshot);
            if (detected.state !== STATE_IDLE) {
                idleStartedAt = 0;
                preOpenStartedAt = 0;
                soldOutStartedAt = 0;
                nextSoldOutRefreshAt = 0;
            }

        // ---------- State 0: 支付/收银台（最高优先级，立即停手响铃）----------
        if (detected.state === STATE_PAYMENT) {
            console.log("【已进入支付/收银台】原因：" + detected.reason + "，立即停止所有自动点击，请尽快付款！");
            notifyPaymentReached(detected.reason);
            return "payment_reached";
        }

        // ---------- State 1: 安全验证/滑块（严禁绕过，暂停等人工）----------
        if (detected.state === STATE_CAPTCHA) {
            consecutiveIdlePolls = 0;
            captchaRounds++;
            var capRes = waitForManualCaptcha(detected.keyword, captchaRounds);
            if (capRes === "payment") {
                notifyPaymentReached("post_captcha_payment");
                return "payment_reached";
            }
            if (capRes !== "cleared") {
                return "captcha_manual_handoff";
            }
            continue;
        }

        // ---------- State 2: 选座页（停手响铃交人工选座）----------
        if (detected.state === STATE_SEAT_SELECTION) {
            console.log("【检测到选座页面(" + detected.keyword + ")】停止自动点击，请立即手动选座！");
            notifyManualHandoff("检测到选座页面(" + detected.keyword + ")，请手动选座");
            return "seat_selection_handoff";
        }

        // ---------- State 3: 拥堵/排队重试与良性弹窗 ----------
        if (detected.state === STATE_CONGESTION) {
            consecutiveIdlePolls = 0;
            stateSteps++;
            if (detected.action === "refresh" && detected.node) {
                var rMode = clickWidgetSmart(detected.node);
                congestionClicks++;
                if (congestionClicks === 1 || congestionClicks % 10 === 0) {
                    console.log("【拥堵刷新】点击「" + detected.label + "」(" + (rMode || "retry") + ")，累计 " + congestionClicks + " 次");
                }
                sleep(paceWithJitter(CONGESTION_PACE_MS, CONGESTION_JITTER_MS));
            } else if (detected.action === "dismiss" && detected.node) {
                var dMode = clickWidgetSmart(detected.node);
                console.log("【提示弹窗】已关闭「" + detected.label + "」(" + (dMode || "retry") + ")");
                sleep(paceWithJitter(ACTION_PACE_MS, ACTION_PACE_JITTER_MS));
            } else {
                if (stateSteps === 1 || stateSteps % 15 === 0) {
                    console.log("【拥堵排队中】检测到「" + detected.label + "」，等待刷新按钮...");
                }
                sleep(paceWithJitter(CONGESTION_PACE_MS, CONGESTION_JITTER_MS));
            }
            continue;
        }

        // ---------- State 4: 确认订单页（核验/勾选实名观演人 -> 演练安全停止 / 正式点去支付）----------
        if (detected.state === STATE_ORDER_CONFIRM) {
            consecutiveIdlePolls = 0;

            var viewerInfo = inspectOrderViewerStatus(snapshot);
            if (viewerInfo.hasRealName && viewerInfo.selected < viewerInfo.required) {
                var pickedViewer = selectNextOrderViewer(snapshot, viewerPriority, attemptedViewerKeys);
                if (pickedViewer) {
                    stateSteps++;
                    console.log("【实名观演人】已选 " + viewerInfo.selected + "/" + viewerInfo.required +
                        " 位，点击勾选「" + pickedViewer.label + "」（方式：" + pickedViewer.mode + "）");
                    // 条件快轮询替代死等：一旦已选人数 +1（通常 25~45ms）立刻进入下一步
                    var prevSel = viewerInfo.selected;
                    waitUntilFast(function () {
                        var s = capturePxqSnapshot(cachedScreen);
                        return inspectOrderViewerStatus(s).selected > prevSel;
                    }, 180, FAST_CONFIRM_STEP_MS);
                    continue;
                }
                console.warn("【实名观演人】需要 " + viewerInfo.required + " 位，当前仅选 " + viewerInfo.selected +
                    " 位且未找到更多未尝试观演人，请手动确认勾选！");
                if (isDebug) {
                    dumpSnapshotDiagnostics("State 4 - 确认订单页(观演人未满)", snapshot, detected.node);
                    return "debug_stopped_viewer_incomplete";
                }
                notifyManualHandoff("确认订单页实名观演人未选满，请手动勾选后支付");
                return "viewer_manual_handoff";
            }

            if (isDebug) {
                if (lastDumpedStage !== STATE_ORDER_CONFIRM) {
                    lastDumpedStage = STATE_ORDER_CONFIRM;
                    dumpSnapshotDiagnostics("State 4 - 确认订单页(安全停止)", snapshot, detected.node);
                }
                console.log("【安全演练模式 isDebug=true】确认订单页已就绪" +
                    (viewerInfo.hasRealName ? ("（实名观演人已选 " + viewerInfo.selected + "/" + viewerInfo.required + " 位）") : "（免实名演出）") +
                    "，按安全规则停止，绝不点击「去支付」！");
                return "debug_stopped_at_order";
            }

            if (payAttempts >= MAX_PAY_ATTEMPTS) {
                console.warn("点击「去支付」已达上限(" + MAX_PAY_ATTEMPTS + " 次)，请手动接管检查页面！");
                notifyManualHandoff("去支付点击达到上限，请手动检查");
                return "max_pay_attempts";
            }

            var payMode = executeOrderPay(detected.node, fallbackPoints.order);
            if (payMode === "debug_stop") {
                return "debug_stopped_at_order";
            }
            stateSteps++;
            payAttempts++;
            if (payAttempts === 1 || payAttempts % 15 === 0) {
                console.log("【确认订单】第 " + payAttempts + "/" + MAX_PAY_ATTEMPTS + " 次点击「去支付」（方式：" + payMode + "）");
            }
            sleep(paceWithJitter(ACTION_PACE_MS, ACTION_PACE_JITTER_MS));
            continue;
        }

        // ---------- State 5: SKU 场次 / 票档 / 张数选择页 ----------
        if (detected.state === STATE_SKU_SELECT) {
            consecutiveIdlePolls = 0;
            if (isDebug && lastDumpedStage !== STATE_SKU_SELECT) {
                lastDumpedStage = STATE_SKU_SELECT;
                dumpSnapshotDiagnostics("State 5 - SKU场次票档页", snapshot, detected.node);
            }

            // 5a. 若配置了目标场次且尚未选中，先按优先级点选场次
            // 性能优化：若当前仅 1 个可售场次且「票价」区已展开，说明已默认选中该唯一场次，直接跳过省 220ms！
            var tierHeader = findFirstMatchingNode(snapshot, SKU_TIER_HEADERS, true);
            if (!sessionSelected && sessionPriority.length > 0) {
                var availSessions = collectAvailableSessions(snapshot);
                if (availSessions.length === 1 && tierHeader) {
                    sessionSelected = true;
                } else {
                    var targetSessionNode = pickByPriority(availSessions, sessionPriority);
                    if (targetSessionNode) {
                        var sessMode = clickWidgetSmart(targetSessionNode.node);
                        sessionSelected = true;
                        stateSteps++;
                        console.log("【SKU场次】已点击场次「" + targetSessionNode.label + "」（方式：" + (sessMode || "none") + "）");
                        sleep(90);
                        continue;
                    }
                }
            }

            // 5b. 检查当前页面是否已展开「票价/票档」；多场次演出可能需先点首个可售场次或向下轻滑
            if (!tierHeader) {
                if (!sessionSelected) {
                    var firstSession = findBestSessionNode(snapshot, []);
                    if (firstSession) {
                        var fsMode = clickWidgetSmart(firstSession.node);
                        sessionSelected = true;
                        stateSteps++;
                        console.log("【SKU场次】未见票价区，自动点击首个可售场次「" + firstSession.label + "」（方式：" + (fsMode || "none") + "）");
                        waitUntilFast(function () {
                            return findFirstMatchingNode(capturePxqSnapshot(cachedScreen), SKU_TIER_HEADERS, true) !== null;
                        }, 220, FAST_CONFIRM_STEP_MS);
                        continue;
                    }
                }
                if (skuScrollAttempts < 2) {
                    skuScrollAttempts++;
                    swipe(Math.round(cachedScreen.w * 0.5), Math.round(cachedScreen.h * 0.65), Math.round(cachedScreen.w * 0.5), Math.round(cachedScreen.h * 0.35), 220);
                    console.log("【SKU滑动】向下滑动以展示票价区（第 " + skuScrollAttempts + " 次）");
                    sleep(180);
                    continue;
                }
            }

            // 5c. 判断是否已有票档被选中（票星球选中票档后底部会出现「数量」/「明细」且「下一步」缩至右侧）
            // 注意：若底部按钮是「已提交缺票登记 / 提交缺票登记 / 缺票登记」(isSoldOutSelection=true)，说明当前选中的是缺票档位，绝不能当成已选可售档位！
            var isSoldOutSelection = Boolean(detected.isSoldOutSelection);
            if (isSoldOutSelection) {
                tierSelected = false;
            }
            var alreadyHasSelectedTier = isSoldOutSelection ? false : isSkuTierAlreadySelected(snapshot, detected.node);
            if (!tierSelected && (!alreadyHasSelectedTier || tierPriority.length > 0)) {
                var tierCandidate = findBestTierNode(snapshot, tierPriority, detected.node, triedTierLabels);
                if (tierCandidate) {
                    // 若「抢票准备」已自动预选中该目标票档（底部总价与该票档单价一致），跳过重复点击防止反选并提速 200ms+
                    if (alreadyHasSelectedTier && doesSelectedPriceMatchTier(snapshot, tierCandidate.label)) {
                        tierSelected = true;
                        skuEmptyTierCount = 0;
                        consecutiveSoldOutBacks = 0;
                        currentTierLabel = tierCandidate.label;
                        nextRetriesOnCurrentTier = 0;
                        console.log("【SKU票档】检测到已自动预选目标票档「" + tierCandidate.label + "」，直接下一步！");
                    } else {
                        var tMode = clickWidgetSmart(tierCandidate.node);
                        stateSteps++;
                        console.log("【SKU票档】已选择票档「" + tierCandidate.label + "」（方式：" + (tMode || "none") + "）");
                        // 条件快轮询替代 240ms 盲等：底部出现数量/明细即立刻推进（通常 25~45ms）
                        var activated = waitUntilFast(function () {
                            var s = capturePxqSnapshot(cachedScreen);
                            var nxt = findSkuNextItem(s);
                            return isSkuTierAlreadySelected(s, nxt ? nxt.node : null);
                        }, 180, FAST_CONFIRM_STEP_MS);
                        // 若点击 180ms 后底部仍未激活（该档位已售罄/不可选），立刻标记失效并顺延下一志愿或直接退回详情页刷新！
                        if (!activated) {
                            console.warn("【票档失效】「" + tierCandidate.label + "」点击后未激活选中态，尝试下一志愿或退回详情页刷新...");
                            triedTierLabels[tierCandidate.label] = true;
                            tierSelected = false;
                            currentTierLabel = "";
                            nextRetriesOnCurrentTier = 0;
                            continue;
                        }
                        tierSelected = true;
                        skuEmptyTierCount = 0;
                        consecutiveSoldOutBacks = 0;
                        currentTierLabel = tierCandidate.label;
                        nextRetriesOnCurrentTier = 0;
                        qtyAdjustmentDone = false;
                        lastObservedQty = 0;
                        stalledQtyPlusCount = 0;
                        continue;
                    }
                } else if (!alreadyHasSelectedTier) {
                    skuEmptyTierCount++;
                    var allTriedExhausted = Object.keys(triedTierLabels).length > 0;
                    // 一旦确认票价区已展开且无任何可售目标票档（底部已是缺票登记时立刻秒退；否则 2 轮极速核验约 100ms 后立马退回详情页复检！）
                    if (tierHeader && (isSoldOutSelection || allTriedExhausted || skuEmptyTierCount >= 2)) {
                        skuEmptyTierCount = 0;
                        consecutiveSoldOutBacks++;
                        sessionSelected = false;
                        tierSelected = false;
                        currentTierLabel = "";
                        triedTierLabels = {};
                        nextRetriesOnCurrentTier = 0;
                        skuScrollAttempts = 0;
                        console.log("【SKU缺票秒退】目标票档均缺票/不可选（底部：" + (detected.label || "缺票登记") +
                            "），立马退回详情页并立刻复检「立即抢票/预订」状态（第 " + consecutiveSoldOutBacks + " 次）...");
                        try {
                            back();
                        } catch (be) {
                            // ignore
                        }
                        // 等待页面离开 SKU 票档页回到详情页（票价标题消失即视为已退回，通常 120~250ms），立马进入下一轮检测
                        waitUntilFast(function () {
                            var s = capturePxqSnapshot(cachedScreen);
                            return findFirstMatchingNode(s, SKU_TIER_HEADERS, true) === null;
                        }, 650, 30);
                        continue;
                    }
                    sleep(50);
                    continue;
                }
            }
            // 安全护栏：底部为缺票登记态时绝不能走到下方点「下一步」
            if (isSoldOutSelection || !detected.node) {
                sleep(40);
                continue;
            }

            // 5d. 如需要购买多张（ticketCount > 1），自动读取当前数量并点加号（遇限购/余票不足防死循环上限）
            if (desiredCount > 1 && !qtyAdjustmentDone) {
                var qtyInfo = readCurrentSkuQuantity(snapshot);
                if (qtyInfo.found) {
                    if (qtyInfo.qty >= desiredCount) {
                        qtyAdjustmentDone = true;
                    } else {
                        if (lastObservedQty > 0 && qtyInfo.qty <= lastObservedQty) {
                            stalledQtyPlusCount++;
                        } else {
                            stalledQtyPlusCount = 0;
                        }
                        lastObservedQty = qtyInfo.qty;
                        if (stalledQtyPlusCount >= 2) {
                            qtyAdjustmentDone = true;
                            console.warn("【SKU张数】当前数量停留在 " + qtyInfo.qty + " 张（可能受限购或余票限制），直接点击下一步！");
                        } else {
                            var prevQty = qtyInfo.qty;
                            var qtyAction = adjustSkuQuantityIfNeeded(snapshot, desiredCount);
                            if (qtyAction === "clicked_plus") {
                                stateSteps++;
                                // 条件快轮询替代 160ms 盲等：张数 +1 即刻继续
                                waitUntilFast(function () {
                                    return readCurrentSkuQuantity(capturePxqSnapshot(cachedScreen)).qty > prevQty;
                                }, 140, FAST_CONFIRM_STEP_MS);
                                continue;
                            }
                            qtyAdjustmentDone = true;
                        }
                    }
                }
            }

            // 5e. 点击「下一步」进入确认订单页；若多票档模式下当前顺位连续多次进不去，自动顺延到下一志愿票档
            var nextMode = clickWidgetSmart(detected.node);
            if (!nextMode && !isDebug) {
                clickFallbackPoint(fallbackPoints.sku);
                nextMode = "fallback_coord";
            }
            stateSteps++;
            skuNextClicks++;
            nextRetriesOnCurrentTier++;
            if (skuNextClicks === 1 || skuNextClicks % 10 === 0) {
                console.log("【SKU确认】点击「" + detected.label + "」（方式：" + (nextMode || "none") + "，累计 " + skuNextClicks + " 次）");
            }
            if (tierPriority.length > 1 && currentTierLabel && nextRetriesOnCurrentTier >= SKU_NEXT_RETRIES_BEFORE_FALLBACK) {
                console.warn("【票档顺延】「" + currentTierLabel + "」连续 " + nextRetriesOnCurrentTier + " 次点击下一步未进入订单页，自动顺延尝试下一志愿票档...");
                triedTierLabels[currentTierLabel] = true;
                tierSelected = false;
                currentTierLabel = "";
                nextRetriesOnCurrentTier = 0;
                qtyAdjustmentDone = false;
                lastObservedQty = 0;
                stalledQtyPlusCount = 0;
            }
            sleep(paceWithJitter(ACTION_PACE_MS, ACTION_PACE_JITTER_MS));
            continue;
        }

        // ---------- State 6: 详情页开抢 CTA ----------
        if (detected.state === STATE_DETAIL_CTA) {
            consecutiveIdlePolls = 0;
            // 若刚刚因 SKU 缺货秒退回详情页，第 1~2 次立即重进不等待；连续空转 >=3 次后做短间隔随机停顿防瞬间触发图形验证
            if (consecutiveSoldOutBacks >= 3) {
                var breathMs = paceWithJitter(700, 400);
                console.log("【防风控微顿】连续 " + consecutiveSoldOutBacks + " 次进档无票，等待 " + breathMs + "ms 后继续重进...");
                sleep(breathMs);
            }
            // 每次从详情页重新进 SKU 时重置 SKU 局部状态
            sessionSelected = false;
            tierSelected = false;
            currentTierLabel = "";
            triedTierLabels = {};
            nextRetriesOnCurrentTier = 0;
            skuScrollAttempts = 0;
            skuEmptyTierCount = 0;
            qtyAdjustmentDone = false;
            lastObservedQty = 0;
            stalledQtyPlusCount = 0;

            if (isDebug && lastDumpedStage !== STATE_DETAIL_CTA) {
                lastDumpedStage = STATE_DETAIL_CTA;
                dumpSnapshotDiagnostics("State 6 - 演出详情页CTA", snapshot, detected.node);
            }

            var ctaMode = clickWidgetSmart(detected.node);
            if (!ctaMode && !isDebug) {
                clickFallbackPoint(fallbackPoints.detail);
                ctaMode = "fallback_coord";
            }
            stateSteps++;
            detailClicks++;
            if (detailClicks === 1 || detailClicks % 10 === 0) {
                console.log("【详情页CTA】点击「" + detected.label + "」（方式：" + (ctaMode || "none") + "，累计 " + detailClicks + " 次）");
            }
            sleep(paceWithJitter(ACTION_PACE_MS, ACTION_PACE_JITTER_MS));
            continue;
        }

        // ---------- State 7: 未开抢等待态 / 切换过渡态 ----------
        consecutiveIdlePolls++;
        var nowIdle = Date.now();
        if (detected.isPreOpen) {
            lastWasPreOpen = true;
            idleStartedAt = 0;
            soldOutStartedAt = 0;
            if (!preOpenStartedAt) {
                preOpenStartedAt = nowIdle;
            }
            if (consecutiveIdlePolls === 1 || (nowIdle - lastIdleLogAt >= 10000)) {
                lastIdleLogAt = nowIdle;
                var preSec = Math.floor((nowIdle - preOpenStartedAt) / 1000);
                var onPrepareSku = findFirstMatchingNode(snapshot, SKU_TIER_HEADERS, true) !== null;
                console.log("当前位于票星球未开抢页面（按钮：" + (detected.preOpenLabel || "抢票准备") +
                    "），极速等待开抢翻转中...（已等待 " + preSec + " 秒）" +
                    (onPrepareSku ? " [提示：开抢前也可退回一步停在演出详情页]" : ""));
            }
            if (nowIdle - preOpenStartedAt >= PRE_OPEN_WAIT_TIMEOUT_MS) {
                console.warn("在未开抢页等待超过 " + Math.round(PRE_OPEN_WAIT_TIMEOUT_MS / 60000) + " 分钟仍未开售，已安全停止！");
                return "preopen_wait_timeout";
            }
            sleep(WAIT_POLL_MS);
            continue;
        }

        if (detected.isSoldOut) {
            idleStartedAt = 0;
            preOpenStartedAt = 0;
            consecutiveSoldOutBacks = 0;
            if (!soldOutStartedAt) {
                soldOutStartedAt = nowIdle;
                lastIdleLogAt = 0;
                nextSoldOutRefreshAt = nowIdle + paceWithJitter(SOLD_OUT_PULL_REFRESH_MS, SOLD_OUT_PULL_REFRESH_JITTER_MS);
            }
            if (lastIdleLogAt === 0 || (nowIdle - lastIdleLogAt >= 15000)) {
                lastIdleLogAt = nowIdle;
                var soSec = Math.floor((nowIdle - soldOutStartedAt) / 1000);
                console.log("当前页面为「" + (detected.soldOutLabel || "抢票提醒/售罄") +
                    "」状态，持续盯回流中（每 4~6 秒自动下拉刷新）...（已守候 " + soSec + " 秒 / " +
                    Math.round(SOLD_OUT_WAIT_TIMEOUT_MS / 60000) + " 分钟）");
            }
            if (nowIdle - soldOutStartedAt >= SOLD_OUT_WAIT_TIMEOUT_MS) {
                console.warn("在缺货/抢票提醒页守候回流超过 " + Math.round(SOLD_OUT_WAIT_TIMEOUT_MS / 60000) + " 分钟，已安全停止！");
                return "soldout_wait_timeout";
            }
            // 每 4~6 秒在安全区域（右中可滚动区，避开左上角控制台与顶部站次栏）自动下拉刷新一次
            if (nextSoldOutRefreshAt > 0 && nowIdle >= nextSoldOutRefreshAt) {
                nextSoldOutRefreshAt = nowIdle + paceWithJitter(SOLD_OUT_PULL_REFRESH_MS, SOLD_OUT_PULL_REFRESH_JITTER_MS);
                var rx = Math.round(cachedScreen.w * 0.65);
                var ry1 = Math.round(cachedScreen.h * 0.45);
                var ry2 = Math.round(cachedScreen.h * 0.78);
                try {
                    swipe(rx, ry1, rx, ry2, 280);
                } catch (se) {
                    // ignore
                }
                sleep(320);
                continue;
            }
            sleep(SOLD_OUT_POLL_MS);
            continue;
        }

        soldOutStartedAt = 0;
        if (!idleStartedAt) {
            idleStartedAt = nowIdle;
        }
        if (consecutiveIdlePolls === 1 || (nowIdle - lastIdleLogAt >= 5000)) {
            lastIdleLogAt = nowIdle;
            var idleSec = Math.floor((nowIdle - idleStartedAt) / 1000);
            if (!snapshot.hasPxqNodes && detected.pkg !== PXQ_PACKAGE_NAME) {
                console.log("等待切回票星球前台... 当前包名：" + (detected.pkg || "未知") +
                    "（已等待 " + idleSec + "/" + Math.round(IDLE_TIMEOUT_MS / 1000) + " 秒）");
            } else {
                console.log("等待票星球页面渲染或进入目标演出页...（已等待 " + idleSec + "/" + Math.round(IDLE_TIMEOUT_MS / 1000) + " 秒）");
            }
        }

        if (nowIdle - idleStartedAt >= IDLE_TIMEOUT_MS) {
            console.warn("连续等待/无匹配已达 " + Math.round(IDLE_TIMEOUT_MS / 1000) + " 秒，已安全停止，请检查手机当前页面！");
            return "idle_timeout";
        }
        sleep(WAIT_POLL_MS);
    }

    if (!isRunning) {
        return "stopped_by_user";
    }
    console.warn("达到最大动作步数上限(" + MAX_STATE_STEPS + ")，自动停止防死循环！");
    return "max_state_steps";
}

// ==================== 单次快照与纯状态判定（高性能，单轮 < 30ms）====================

/**
 * 短时条件快轮询：一旦 UI 渲染到位立即返回 true，替代僵硬的固定 sleep(200+)
 */
function waitUntilFast(predicateFn, maxMs, stepMs) {
    var step = (typeof stepMs === "number" && stepMs > 0) ? stepMs : FAST_CONFIRM_STEP_MS;
    var deadline = Date.now() + (maxMs > 0 ? maxMs : 150);
    while (isRunning && Date.now() < deadline) {
        sleep(step);
        try {
            if (predicateFn()) {
                return true;
            }
        } catch (e) {
            // ignore transient UI error
        }
    }
    return false;
}

/**
 * 开抢倒计时末尾极速底部探针：仅扫描屏幕底部 22% 区域（~8 节点，约 3ms/轮）
 * 不依赖 vivo 上容易滞后的 currentPackage()，直接以底部节点真实包名 com.piaoyou.piaoxingqiu 为准！
 * 返回：
 *   - { node, label } : 详情页底部已翻转为「立即预订/立即购买/立即购票」
 *   - "sku_opened"    : 票档准备页底部已翻转为「下一步/确定」，立刻交由完整状态机选档提交
 *   - "still_preopen" : 仍处于「抢票准备/倒计时」未开抢态
 *   - null            : 已离开票星球或页面切换，交回完整状态机判定
 */
function probeBottomDetailCtaFast(screen) {
    var sc = screen || getScreenSize();
    var minY = Math.round(sc.h * 0.78);
    var sawPxqNode = false;
    var sawPreOpen = false;
    var sawSkuNext = false;
    var bestCta = null;
    try {
        var nodes = boundsInside(0, minY, sc.w, sc.h).find();
        if (!nodes || nodes.length === 0) {
            return null;
        }
        for (var i = 0; i < nodes.length; i++) {
            var n = nodes[i];
            if (!n) {
                continue;
            }
            var nPkg = "";
            try {
                nPkg = String(n.packageName() || "");
            } catch (pe) {
                nPkg = "";
            }
            if (nPkg !== PXQ_PACKAGE_NAME) {
                continue;
            }
            sawPxqNode = true;
            var lb = getNodeLabel(n);
            if (!lb || lb.length > 24) {
                continue;
            }
            for (var k = 0; k < DETAIL_CTA_LABELS.length; k++) {
                if (lb === DETAIL_CTA_LABELS[k]) {
                    bestCta = { node: n, label: lb };
                    break;
                }
            }
            if (bestCta) {
                return bestCta;
            }
            if (DETAIL_CTA_REGEX.test(lb) && !isNegativeContextText(lb)) {
                bestCta = { node: n, label: lb };
                continue;
            }
            for (var s = 0; s < SKU_NEXT_LABELS.length; s++) {
                if (lb === SKU_NEXT_LABELS[s]) {
                    sawSkuNext = true;
                    break;
                }
            }
            if (!sawPreOpen) {
                for (var p = 0; p < PRE_OPEN_BUTTON_LABELS.length; p++) {
                    if (lb === PRE_OPEN_BUTTON_LABELS[p]) {
                        sawPreOpen = true;
                        break;
                    }
                }
            }
        }
    } catch (e) {
        return null;
    }
    if (!sawPxqNode) {
        return null;
    }
    if (bestCta) {
        return bestCta;
    }
    if (sawSkuNext) {
        return "sku_opened";
    }
    return sawPreOpen ? "still_preopen" : null;
}

/**
 * 单次拉取当前屏幕上票星球节点快照（跳过无用的 className IPC、优先读 Flutter desc、复用屏幕尺寸缓存）
 * 若屏幕中已存在 com.piaoyou.piaoxingqiu 节点，直接将有效包名修正为 PXQ_PACKAGE_NAME，避免 vivo 手势栏/悬浮窗导致误报「等待切回票星球前台」
 */
function capturePxqSnapshot(screenOpt) {
    var pkg = getCurrentPackageSafe();
    var screen = screenOpt || getScreenSize();
    var items = [];
    var hasPxqNodes = false;
    try {
        var rawNodes = boundsInside(0, 0, screen.w, screen.h).find();
        if (rawNodes) {
            for (var i = 0; i < rawNodes.length; i++) {
                var n = rawNodes[i];
                if (!n) {
                    continue;
                }
                var nPkg = "";
                try {
                    nPkg = String(n.packageName() || "");
                } catch (pe) {
                    nPkg = "";
                }
                if (nPkg === PXQ_PACKAGE_NAME) {
                    hasPxqNodes = true;
                } else if (!isExternalPackageName(nPkg)) {
                    continue;
                }
                var lb = getNodeLabel(n);
                var clk = false;
                try {
                    clk = Boolean(n.clickable());
                } catch (e) {
                    clk = false;
                }
                if (!lb && !clk) {
                    continue;
                }
                var b = getBoundsSafe(n);
                if (!b || b.width() <= 0 || b.height() <= 0) {
                    continue;
                }
                items.push({
                    node: n,
                    label: lb,
                    bounds: b,
                    cx: b.centerX(),
                    cy: b.centerY(),
                    w: b.width(),
                    h: b.height(),
                    clickable: clk
                });
            }
        }
    } catch (e) {
        // 界面切换瞬间安全返回空快照
    }
    var effectivePkg = (hasPxqNodes && !isExternalPaymentPackage(pkg)) ? PXQ_PACKAGE_NAME : pkg;
    return {
        pkg: effectivePkg,
        rawPkg: pkg,
        hasPxqNodes: hasPxqNodes,
        screen: screen,
        items: items
    };
}

function detectCurrentState(snapshot) {
    var pkg = snapshot.pkg;
    var screen = snapshot.screen;
    var items = snapshot.items;

    // 预判定页面骨架标志，防止确认订单页/详情页误判为支付收银台
    var orderPayItem = findOrderPayItem(snapshot);
    var hasOrderTitle = findFirstMatchingNode(snapshot, ORDER_PAGE_TITLES, true) !== null;
    var skuNextItem = findSkuNextItem(snapshot);
    var detailCtaItem = findDetailCtaItem(snapshot);
    var preOpenItem = findPreOpenItem(snapshot);

    // Priority 0: 支付/收银台（最高优先级）
    var paymentReason = detectPaymentReached(snapshot, orderPayItem, hasOrderTitle, skuNextItem, detailCtaItem, preOpenItem);
    if (paymentReason) {
        return { state: STATE_PAYMENT, reason: paymentReason, pkg: pkg };
    }

    // Priority 1: 安全验证/滑块
    var capKw = findKeywordInSnapshot(items, CAPTCHA_KEYWORDS, false, 40);
    if (capKw) {
        return { state: STATE_CAPTCHA, keyword: capKw, pkg: pkg };
    }

    // Priority 2: 选座页
    var seatKw = findKeywordInSnapshot(items, SEAT_SELECTION_KEYWORDS, true, 16);
    if (seatKw) {
        return { state: STATE_SEAT_SELECTION, keyword: seatKw, pkg: pkg };
    }

    // Priority 3: 拥堵刷新与良性提示弹窗
    var refreshHit = findCongestionRefreshItem(items);
    if (refreshHit) {
        return { state: STATE_CONGESTION, action: "refresh", label: refreshHit.label, node: refreshHit.node, pkg: pkg };
    }
    var congCtx = findKeywordInSnapshot(items, CONGESTION_CONTEXT_KEYWORDS, false, 40);
    if (congCtx) {
        return { state: STATE_CONGESTION, action: "wait", label: congCtx, node: null, pkg: pkg };
    }
    var modalHit = findBenignModalItem(items);
    if (modalHit) {
        return { state: STATE_CONGESTION, action: "dismiss", label: modalHit.label, node: modalHit.node, pkg: pkg };
    }

    // Priority 4: 确认订单页
    if (orderPayItem || hasOrderTitle) {
        return {
            state: STATE_ORDER_CONFIRM,
            node: orderPayItem ? orderPayItem.node : null,
            label: orderPayItem ? orderPayItem.label : "去支付",
            pkg: pkg
        };
    }

    // Priority 5: SKU 场次/票档页
    // 5a: 正常在售 SKU（底部是「下一步/确定」）
    if (skuNextItem) {
        return {
            state: STATE_SKU_SELECT,
            node: skuNextItem.node,
            label: skuNextItem.label,
            isSoldOutSelection: false,
            pkg: pkg
        };
    }
    // 5b: 缺票登记态 SKU（例如当前默认选中的 680元 缺票，底部变成「缺票登记/提交缺票登记/已提交缺票登记」）：
    //     必须仍进 STATE_SKU_SELECT——如果其他志愿票档有票就秒切有票档位，如果全部缺票则立马 back() 退回详情页复检！
    var soldOutItem = findLowerExactItem(snapshot, SOLD_OUT_BUTTON_LABELS, Math.round(screen.h * 0.78));
    if (soldOutItem && !preOpenItem && (
        findFirstMatchingNode(snapshot, SKU_TIER_HEADERS, true) !== null ||
        findFirstMatchingNode(snapshot, SKU_SESSION_HEADERS, true) !== null
    )) {
        return {
            state: STATE_SKU_SELECT,
            node: null,
            label: soldOutItem.label,
            isSoldOutSelection: true,
            pkg: pkg
        };
    }

    // Priority 6: 演出详情页开抢 CTA（只要底部主按钮已翻转为「立即预订/立即购买/立即抢票」，即刻放行，不被残余倒计时/提醒文案阻挡）
    if (detailCtaItem) {
        return {
            state: STATE_DETAIL_CTA,
            node: detailCtaItem.node,
            label: detailCtaItem.label,
            pkg: pkg
        };
    }

    // Priority 7: 未开抢/等待/售罄态
    return {
        state: STATE_IDLE,
        pkg: pkg,
        isPreOpen: preOpenItem !== null,
        preOpenLabel: preOpenItem ? preOpenItem.label : "",
        isSoldOut: soldOutItem !== null,
        soldOutLabel: soldOutItem ? soldOutItem.label : ""
    };
}

// ==================== 各页面精准识别辅助 ====================

function isExternalPaymentPackage(pkg) {
    for (var i = 0; i < EXTERNAL_PAYMENT_PACKAGES.length; i++) {
        if (pkg === EXTERNAL_PAYMENT_PACKAGES[i]) {
            return true;
        }
    }
    return false;
}

function detectPaymentReached(snapshot, orderPayItem, hasOrderTitle, skuNextItem, detailCtaItem, preOpenItem) {
    if (isExternalPaymentPackage(snapshot.pkg)) {
        return "外部支付应用(" + snapshot.pkg + ")";
    }
    var strongKw = findKeywordInSnapshot(snapshot.items, STRONG_PAYMENT_KEYWORDS, true, 24);
    if (strongKw && !hasOrderTitle) {
        return "收银台文案(" + strongKw + ")";
    }
    if (!orderPayItem && !hasOrderTitle && !skuNextItem && !detailCtaItem && !preOpenItem) {
        for (var i = 0; i < snapshot.items.length; i++) {
            var lb = snapshot.items[i].label;
            if (lb && lb.length <= 24 && PAY_METHOD_REGEX.test(lb)) {
                return "支付方式页(" + lb + ")";
            }
        }
    }
    return null;
}

function findOrderPayItem(snapshot) {
    var minY = Math.round(snapshot.screen.h * 0.75);
    return findLowerExactItem(snapshot, ORDER_PAY_LABELS, minY);
}

function findSkuNextItem(snapshot) {
    var minY = Math.round(snapshot.screen.h * 0.75);
    var nextItem = findLowerExactItem(snapshot, SKU_NEXT_LABELS, minY);
    if (!nextItem) {
        return null;
    }
    // 确认确实处于 SKU 页上下文（有「场次」/「票价」/「数量」之一）
    var hasSkuMarker = findFirstMatchingNode(snapshot, SKU_SESSION_HEADERS, true) !== null ||
        findFirstMatchingNode(snapshot, SKU_TIER_HEADERS, true) !== null ||
        findFirstMatchingNode(snapshot, ["数量"], true) !== null;
    return hasSkuMarker ? nextItem : null;
}

function findDetailCtaItem(snapshot) {
    var minY = Math.round(snapshot.screen.h * 0.78);
    var exact = findLowerExactItem(snapshot, DETAIL_CTA_LABELS, minY);
    if (exact && !isNegativeContextText(exact.label)) {
        return exact;
    }
    var best = null;
    for (var i = 0; i < snapshot.items.length; i++) {
        var it = snapshot.items[i];
        if (it.cy < minY || !it.label || it.label.length > 24) {
            continue;
        }
        if (DETAIL_CTA_REGEX.test(it.label) && !isNegativeContextText(it.label)) {
            if (!best || it.cy >= best.cy) {
                best = it;
            }
        }
    }
    return best;
}

function findPreOpenItem(snapshot) {
    var minY = Math.round(snapshot.screen.h * 0.78);
    var btn = findLowerExactItem(snapshot, PRE_OPEN_BUTTON_LABELS, minY);
    if (btn) {
        return btn;
    }
    for (var i = 0; i < snapshot.items.length; i++) {
        var it = snapshot.items[i];
        if (it.cy >= minY && it.label && PRE_OPEN_TIME_REGEX.test(it.label)) {
            return it;
        }
    }
    return null;
}

function findLowerExactItem(snapshot, labels, minY) {
    var best = null;
    for (var l = 0; l < labels.length; l++) {
        var target = labels[l];
        for (var i = 0; i < snapshot.items.length; i++) {
            var it = snapshot.items[i];
            if (it.cy < minY || it.label !== target) {
                continue;
            }
            if (!best || it.cy >= best.cy) {
                best = it;
            }
        }
        if (best) {
            return best;
        }
    }
    return null;
}

function findFirstMatchingNode(snapshot, labels, exactOnly) {
    for (var i = 0; i < snapshot.items.length; i++) {
        var it = snapshot.items[i];
        if (!it.label) {
            continue;
        }
        for (var j = 0; j < labels.length; j++) {
            if (exactOnly ? (it.label === labels[j]) : (it.label.indexOf(labels[j]) !== -1)) {
                return it;
            }
        }
    }
    return null;
}

function findKeywordInSnapshot(items, keywords, rejectNegative, maxLen) {
    for (var k = 0; k < keywords.length; k++) {
        var kw = keywords[k];
        for (var i = 0; i < items.length; i++) {
            var lb = items[i].label;
            if (!lb || (maxLen > 0 && lb.length > maxLen)) {
                continue;
            }
            if (lb.indexOf(kw) !== -1) {
                if (rejectNegative && isNegativeContextText(lb)) {
                    continue;
                }
                return kw;
            }
        }
    }
    return null;
}

function findCongestionRefreshItem(items) {
    for (var k = 0; k < CONGESTION_REFRESH_KEYWORDS.length; k++) {
        var kw = CONGESTION_REFRESH_KEYWORDS[k];
        for (var i = 0; i < items.length; i++) {
            var it = items[i];
            if (!it.label || it.label.length > 16 || isForbiddenCongestionText(it.label)) {
                continue;
            }
            if (it.label.indexOf(kw) !== -1) {
                return it;
            }
        }
    }
    return null;
}

function findBenignModalItem(items) {
    for (var k = 0; k < BENIGN_MODAL_KEYWORDS.length; k++) {
        var kw = BENIGN_MODAL_KEYWORDS[k];
        for (var i = 0; i < items.length; i++) {
            if (items[i].label === kw && !isForbiddenCongestionText(items[i].label)) {
                return items[i];
            }
        }
    }
    return null;
}

// ==================== SKU 场次、票档、张数智能选择 ====================

function rectsOverlap(a, b) {
    if (!a || !b) {
        return false;
    }
    return a.left < b.right && a.right > b.left && a.top < b.bottom && a.bottom > b.top;
}

function containsAnyKeyword(text, keywords) {
    if (!text || !keywords) {
        return false;
    }
    for (var i = 0; i < keywords.length; i++) {
        if (text.indexOf(keywords[i]) !== -1) {
            return true;
        }
    }
    return false;
}

/**
 * 检查卡片自身文案或覆盖在其右上角的角标（如「暂未开售」「缺货」「售罄」）是否不可售
 */
function isCardUnavailable(snapshot, cardItem) {
    if (containsAnyKeyword(cardItem.label, UNAVAILABLE_BADGE_KEYWORDS)) {
        return true;
    }
    for (var i = 0; i < snapshot.items.length; i++) {
        var other = snapshot.items[i];
        if (other === cardItem || other.clickable || !other.label || other.label.length > 10) {
            continue;
        }
        if (containsAnyKeyword(other.label, UNAVAILABLE_BADGE_KEYWORDS) && rectsOverlap(cardItem.bounds, other.bounds)) {
            return true;
        }
    }
    return false;
}

function collectAvailableSessions(snapshot) {
    var sessionHeader = findFirstMatchingNode(snapshot, SKU_SESSION_HEADERS, true);
    if (!sessionHeader) {
        return [];
    }
    var tierHeader = findFirstMatchingNode(snapshot, SKU_TIER_HEADERS, true);
    var minY = sessionHeader.bounds.bottom - 5;
    var maxY = tierHeader ? tierHeader.bounds.top : Math.round(snapshot.screen.h * 0.80);

    var candidates = [];
    for (var i = 0; i < snapshot.items.length; i++) {
        var it = snapshot.items[i];
        if (!it.clickable || !it.label || it.cy < minY || it.cy > maxY) {
            continue;
        }
        if (it.w < 120 || it.h < 60 || it.h > 360) {
            continue;
        }
        if (isCardUnavailable(snapshot, it)) {
            continue;
        }
        candidates.push(it);
    }
    return candidates;
}

function findBestSessionNode(snapshot, priorityList) {
    return pickByPriority(collectAvailableSessions(snapshot), priorityList);
}

function isSkuTierAlreadySelected(snapshot, nextNode) {
    // 票星球实测：选中票档后会立刻出现「数量」与「明细」，且底部「下一步」从通栏收缩到右半屏
    var hasQty = findFirstMatchingNode(snapshot, ["数量"], true) !== null;
    var hasDetail = findFirstMatchingNode(snapshot, ["明细"], true) !== null;
    if (hasQty || hasDetail) {
        return true;
    }
    if (nextNode) {
        var b = getBoundsSafe(nextNode);
        if (b && b.left > Math.round(snapshot.screen.w * 0.45)) {
            return true;
        }
    }
    return false;
}

function findBestTierNode(snapshot, priorityList, nextNode, excludeMap) {
    var tierHeader = findFirstMatchingNode(snapshot, SKU_TIER_HEADERS, true);
    if (!tierHeader) {
        return null;
    }
    var qtyHeader = findFirstMatchingNode(snapshot, ["数量"], true);
    var minY = tierHeader.bounds.bottom - 5;
    var maxY = qtyHeader
        ? qtyHeader.bounds.top
        : (nextNode && getBoundsSafe(nextNode) ? (getBoundsSafe(nextNode).top - 20) : Math.round(snapshot.screen.h * 0.82));

    var candidates = [];
    for (var i = 0; i < snapshot.items.length; i++) {
        var it = snapshot.items[i];
        if (!it.clickable || !it.label || it.cy < minY || it.cy > maxY) {
            continue;
        }
        if (it.w < 100 || it.h < 60 || it.h > 360) {
            continue;
        }
        if (it.label === "明细" || it.label === "下一步" || it.label === "抢票准备") {
            continue;
        }
        if (excludeMap && excludeMap[it.label]) {
            continue;
        }
        if (isCardUnavailable(snapshot, it)) {
            continue;
        }
        candidates.push(it);
    }
    return pickByPriority(candidates, priorityList, excludeMap);
}

function keywordMatchesLabelSafely(label, kw) {
    if (!label || !kw) {
        return false;
    }
    if (label === kw) {
        return true;
    }
    var startsDigit = /^\d/.test(kw);
    var endsDigit = /\d$/.test(kw);
    var pos = 0;
    while (pos <= label.length - kw.length) {
        var idx = label.indexOf(kw, pos);
        if (idx === -1) {
            return false;
        }
        var prevOk = !startsDigit || idx === 0 || !/\d/.test(label.charAt(idx - 1));
        var nextPos = idx + kw.length;
        var nextOk = !endsDigit || nextPos >= label.length || !/\d/.test(label.charAt(nextPos));
        if (prevOk && nextOk) {
            return true;
        }
        pos = idx + 1;
    }
    return false;
}

function pickByPriority(candidates, priorityList, excludeMap) {
    if (!candidates || candidates.length === 0) {
        return null;
    }
    if (priorityList && priorityList.length > 0) {
        // 先精确匹配（避免 "1280元" 误先命中 "包厢 1280元"），再数字边界安全包含匹配（避免 "680元" 误匹配 "1680元"）
        for (var p = 0; p < priorityList.length; p++) {
            var kw = priorityList[p];
            if (excludeMap && excludeMap[kw]) {
                continue;
            }
            for (var i = 0; i < candidates.length; i++) {
                if (candidates[i].label === kw) {
                    return candidates[i];
                }
            }
            for (var j = 0; j < candidates.length; j++) {
                if (keywordMatchesLabelSafely(candidates[j].label, kw)) {
                    return candidates[j];
                }
            }
        }
        return null;
    }
    return candidates[0];
}

function readCurrentSkuQuantity(snapshot) {
    var qtyHeader = findFirstMatchingNode(snapshot, ["数量"], true);
    if (!qtyHeader) {
        return { found: false, qty: 1, rowY: 0, countItem: null };
    }
    var rowY = qtyHeader.cy;
    for (var i = 0; i < snapshot.items.length; i++) {
        var it = snapshot.items[i];
        if (Math.abs(it.cy - rowY) <= 70 && /^\d+$/.test(it.label) && it.cx > snapshot.screen.w * 0.5) {
            var q = parseInt(it.label, 10);
            if (!isNaN(q) && q >= 1) {
                return { found: true, qty: q, rowY: rowY, countItem: it };
            }
        }
    }
    return { found: false, qty: 1, rowY: rowY, countItem: null };
}

/**
 * 判断 SKU 底部显示的当前总价（除以张数）是否已与目标票档价格一致（防止重复点击已预选的票档导致反选）
 */
function doesSelectedPriceMatchTier(snapshot, tierLabel) {
    if (!tierLabel) {
        return false;
    }
    var tierNumMatch = /(\d+(?:\.\d+)?)/.exec(String(tierLabel));
    if (!tierNumMatch) {
        return false;
    }
    var tierPrice = parseFloat(tierNumMatch[1]);
    if (isNaN(tierPrice) || tierPrice <= 0) {
        return false;
    }
    var qtyInfo = readCurrentSkuQuantity(snapshot);
    var qty = qtyInfo.found ? qtyInfo.qty : 1;
    var minY = Math.round(snapshot.screen.h * 0.85);
    for (var i = 0; i < snapshot.items.length; i++) {
        var it = snapshot.items[i];
        if (it.cy < minY || !it.label) {
            continue;
        }
        var m = /^[¥￥]\s*(\d+(?:\.\d+)?)$/.exec(it.label);
        if (m) {
            var totalPrice = parseFloat(m[1]);
            if (!isNaN(totalPrice) && Math.abs(totalPrice - tierPrice * qty) < 0.05) {
                return true;
            }
        }
    }
    return false;
}

function adjustSkuQuantityIfNeeded(snapshot, desiredCount) {
    var qtyInfo = readCurrentSkuQuantity(snapshot);
    if (!qtyInfo.found || !qtyInfo.countItem) {
        return "no_count_node";
    }
    var curQty = qtyInfo.qty;
    if (curQty >= desiredCount) {
        return "ok";
    }
    // 找数量数字右侧同行的可点击「+」按钮
    var plusItem = null;
    for (var j = 0; j < snapshot.items.length; j++) {
        var btn = snapshot.items[j];
        if (btn.clickable && Math.abs(btn.cy - qtyInfo.rowY) <= 70 && btn.cx > qtyInfo.countItem.bounds.right) {
            if (!plusItem || btn.cx < plusItem.cx) {
                plusItem = btn;
            }
        }
    }
    if (!plusItem) {
        return "no_plus_btn";
    }
    var mode = clickWidgetSmart(plusItem.node);
    console.log("【SKU张数】当前 " + curQty + " 张 < 目标 " + desiredCount + " 张，点击「+」（方式：" + (mode || "none") + "）");
    return "clicked_plus";
}

// ==================== 确认订单页实名观演人核验与勾选 ====================

/**
 * 实机校准结构（票星球 v4.71.0 实名制订单页）：
 *   [94,1219-176,1275] desc="已选"
 *   [176,1219-202,1275] desc="0"          (选中 1 人后变为 "1")
 *   [202,1219-735,1275] desc="/1位，入场时需携带对应证件"
 */
function inspectOrderViewerStatus(snapshot) {
    var reqItem = null;
    var required = 0;
    for (var i = 0; i < snapshot.items.length; i++) {
        var it = snapshot.items[i];
        var m = VIEWER_REQUIRED_REGEX.exec(it.label);
        if (m) {
            reqItem = it;
            required = parseInt(m[1], 10);
            break;
        }
    }
    if (!reqItem || isNaN(required) || required <= 0) {
        return { hasRealName: false, selected: 0, required: 0, rowY: 0 };
    }

    var rowY = reqItem.cy;
    var selected = 0;
    var foundCount = false;
    for (var j = 0; j < snapshot.items.length; j++) {
        var numItem = snapshot.items[j];
        if (Math.abs(numItem.cy - rowY) <= 45 && numItem.cx < reqItem.bounds.left + 20 && /^\d+$/.test(numItem.label)) {
            selected = parseInt(numItem.label, 10);
            foundCount = true;
            break;
        }
    }
    return {
        hasRealName: true,
        selected: foundCount ? selected : 0,
        required: required,
        rowY: rowY
    };
}

function selectNextOrderViewer(snapshot, viewerPriority, attemptedMap) {
    var status = inspectOrderViewerStatus(snapshot);
    var minY = status.rowY > 0 ? status.rowY : Math.round(snapshot.screen.h * 0.25);
    var maxY = Math.round(snapshot.screen.h * 0.85);

    var viewerCards = [];
    for (var i = 0; i < snapshot.items.length; i++) {
        var it = snapshot.items[i];
        if (!it.clickable || !it.label || it.cy <= minY || it.cy >= maxY) {
            continue;
        }
        if (it.label === "修改" || it.label === "新增" || it.label === "暂无可用") {
            continue;
        }
        if (containsAnyKeyword(it.label, VIEWER_ID_MARKERS) || matchesAnyName(it.label, viewerPriority)) {
            var key = it.label + "@" + it.cy;
            if (!attemptedMap[key]) {
                viewerCards.push({ item: it, key: key });
            }
        }
    }

    if (viewerCards.length === 0) {
        return null;
    }

    var chosen = null;
    if (viewerPriority && viewerPriority.length > 0) {
        for (var p = 0; p < viewerPriority.length && !chosen; p++) {
            var name = viewerPriority[p];
            for (var c = 0; c < viewerCards.length; c++) {
                if (viewerCards[c].item.label.indexOf(name) !== -1) {
                    chosen = viewerCards[c];
                    break;
                }
            }
        }
    } else {
        chosen = viewerCards[0];
    }

    if (!chosen) {
        return null;
    }
    attemptedMap[chosen.key] = true;
    var mode = clickWidgetSmart(chosen.item.node);
    var shortName = chosen.item.label.split(/[\r\n]+/)[0];
    return { label: shortName, mode: mode || "none" };
}

function matchesAnyName(label, names) {
    if (!label || !names || !names.length) {
        return false;
    }
    for (var i = 0; i < names.length; i++) {
        if (label.indexOf(names[i]) !== -1) {
            return true;
        }
    }
    return false;
}

function executeOrderPay(payNode, fallbackPoint) {
    // 二重安全锁：演练模式绝对不点击「去支付」
    if (isDebug) {
        console.log("【安全演练模式 isDebug=true】已拦截「去支付」动作！");
        return "debug_stop";
    }
    if (payNode) {
        var mode = clickWidgetSmart(payNode);
        if (mode) {
            return mode;
        }
    }
    clickFallbackPoint(fallbackPoint);
    return "fallback_coord";
}

// ==================== 点击、坐标与诊断 ====================

function clickWidgetSmart(node) {
    if (!node) {
        return null;
    }
    // 票星球 Flutter 实机验证：优先直接 widget.click()（300ms 级响应），失败再走拟人短按压 bounds 中心
    try {
        if (node.clickable() && node.click()) {
            return "widget";
        }
    } catch (e) {
        // 降级到 bounds 点击
    }
    var screen = getScreenSize();
    var rect = getBoundsSafe(node);
    if (rect && rect.width() > 0 && rect.height() > 0) {
        var cx = rect.centerX();
        var cy = rect.centerY();
        if (cx >= 0 && cx <= screen.w && cy >= 0 && cy <= screen.h) {
            var j = applyClickJitter(cx, cy, CLICK_JITTER_PX, screen.w, screen.h, rect);
            if (tapPointHuman(j.x, j.y)) {
                return "bounds";
            }
        }
    }
    return null;
}

function clickFallbackPoint(point) {
    if (!point) {
        return false;
    }
    var screen = getScreenSize();
    var j = applyClickJitter(point.x, point.y, CLICK_JITTER_PX, screen.w, screen.h, null);
    return tapPointHuman(j.x, j.y);
}

function tapPointHuman(x, y) {
    var dur = 35 + Math.floor(Math.random() * 31);
    try {
        if (typeof press === "function" && press(x, y, dur)) {
            return true;
        }
    } catch (e) {
        // fallback to click
    }
    try {
        return click(x, y);
    } catch (e) {
        return false;
    }
}

function dumpSnapshotDiagnostics(stageTitle, snapshot, primaryNode) {
    console.log("-------- [调试诊断] " + stageTitle + " --------");
    console.log("包名: " + (snapshot.pkg || "未知") + " | 节点数: " + snapshot.items.length);
    if (primaryNode) {
        var pb = getBoundsSafe(primaryNode);
        console.log("主目标: [" + getNodeLabel(primaryNode) + "] center=" + (pb ? ("(" + pb.centerX() + "," + pb.centerY() + ")") : "无"));
    }
    var printed = 0;
    for (var i = 0; i < snapshot.items.length && printed < 15; i++) {
        var it = snapshot.items[i];
        if (!it.label) {
            continue;
        }
        var shortLbl = it.label.replace(/[\r\n]+/g, " ");
        if (shortLbl.length > 26) {
            shortLbl = shortLbl.substring(0, 26) + "...";
        }
        console.log("  [" + shortLbl + "] clk=" + it.clickable + " (" + it.cx + "," + it.cy + ")");
        printed++;
    }
    console.log("------------------------------------------");
}

// ==================== 验证码人工接管 ====================

function waitForManualCaptcha(keyword, round) {
    if (round > MAX_CAPTCHA_ROUNDS) {
        console.warn("【安全验证(" + keyword + ")】触发超过上限(" + MAX_CAPTCHA_ROUNDS + " 次)，已停止请人工接管！");
        notifyManualHandoff("连续触发安全验证，请手动完成");
        return "timeout";
    }
    console.warn("【安全验证(" + keyword + ")】已立即暂停自动点击！（第 " + round + "/" + MAX_CAPTCHA_ROUNDS + " 次），请手动完成验证...");
    vibrateSafe(600);
    if (isRingingBell) {
        ringingBell(ALERT_RING_DURATION_MS, function () {
            var snap = capturePxqSnapshot();
            return !findKeywordInSnapshot(snap.items, CAPTCHA_KEYWORDS, false, 40) || isExternalPaymentPackage(snap.pkg);
        });
    }
    var deadline = Date.now() + CAPTCHA_WAIT_TIMEOUT_MS;
    while (isRunning && Date.now() < deadline) {
        var snap = capturePxqSnapshot();
        if (isExternalPaymentPackage(snap.pkg)) {
            return "payment";
        }
        if (!findKeywordInSnapshot(snap.items, CAPTCHA_KEYWORDS, false, 40)) {
            console.log("安全验证已通过，恢复状态机...");
            sleep(150);
            return "cleared";
        }
        sleep(CAPTCHA_POLL_MS);
    }
    return isRunning ? "timeout" : "stopped";
}

// ==================== 时间输入、服务器校时与倒计时 ====================

function isImmediateStartInput(input) {
    if (input == null) {
        return false;
    }
    var trimmed = String(input).trim().toLowerCase();
    return trimmed === "" || trimmed === "now" || trimmed === "立即";
}

function resolveSellTimeInput() {
    if (defaultSellTime != null && String(defaultSellTime).trim() !== "") {
        var preset = String(defaultSellTime).trim();
        if (isImmediateStartInput(preset)) {
            return "now";
        }
        if (isValidSellTimeFormat(preset) && !isNaN(parseSellTimestamp(preset, Date.now()))) {
            console.log("使用顶部默认开抢时间：" + preset);
            return preset;
        }
        console.warn("顶部 defaultSellTime 格式无效(" + preset + ")，转为弹窗输入");
    }
    while (isRunning) {
        var hint = isDebug ? "now" : "";
        var input = rawInput(
            "请输入票星球开抢时间（如 12-11 10:18 或 12-11 10:18:00）；输入 now 或留空直接点确定可立即开始",
            hint
        );
        if (input === null) {
            console.log("用户取消输入，脚本退出");
            return null;
        }
        var trimmed = String(input).trim();
        if (isImmediateStartInput(trimmed)) {
            return "now";
        }
        if (!isValidSellTimeFormat(trimmed) || isNaN(parseSellTimestamp(trimmed, Date.now()))) {
            alert("时间格式无效！请输入如 12-11 10:18、12-11 10:18:00，或输入 now / 留空立即开始。");
            continue;
        }
        return trimmed;
    }
    return null;
}

function isValidSellTimeFormat(str) {
    return /^(\d{4}-)?\d{1,2}-\d{1,2}\s+\d{1,2}:\d{1,2}(:\d{1,2})?$/.test(String(str).trim());
}

function parseSellTimestamp(inputTime, nowTimestamp) {
    if (inputTime == null) {
        return NaN;
    }
    var trimmed = String(inputTime).trim();
    if (!isValidSellTimeFormat(trimmed)) {
        return NaN;
    }
    var parts = trimmed.split(/\s+/);
    var dateParts = parts[0].split("-");
    var timeParts = parts[1].split(":");
    var nowMs = (typeof nowTimestamp === "number" && !isNaN(nowTimestamp)) ? nowTimestamp : Date.now();
    var beijingNow = new Date(nowMs + BEIJING_OFFSET_MS);

    var year, month, day;
    var explicitYear = false;
    if (dateParts.length === 3) {
        year = parseInt(dateParts[0], 10);
        month = parseInt(dateParts[1], 10) - 1;
        day = parseInt(dateParts[2], 10);
        explicitYear = true;
    } else if (dateParts.length === 2) {
        year = beijingNow.getUTCFullYear();
        month = parseInt(dateParts[0], 10) - 1;
        day = parseInt(dateParts[1], 10);
    } else {
        return NaN;
    }
    var hour = parseInt(timeParts[0], 10);
    var minute = parseInt(timeParts[1], 10);
    var second = timeParts.length === 3 ? parseInt(timeParts[2], 10) : 0;
    if (isNaN(year) || isNaN(month) || isNaN(day) || isNaN(hour) || isNaN(minute) || isNaN(second)) {
        return NaN;
    }
    var target = buildBeijingUtcMs(year, month, day, hour, minute, second);
    if (isNaN(target)) {
        return NaN;
    }
    var HALF_YEAR_MS = 180 * 24 * 60 * 60 * 1000;
    if (!explicitYear && (nowMs - target) > HALF_YEAR_MS) {
        target = buildBeijingUtcMs(year + 1, month, day, hour, minute, second);
    }
    return target;
}

function buildBeijingUtcMs(year, month, day, hour, minute, second) {
    var check = new Date(Date.UTC(year, month, day, hour, minute, second, 0));
    if (
        check.getUTCFullYear() !== year ||
        check.getUTCMonth() !== month ||
        check.getUTCDate() !== day ||
        check.getUTCHours() !== hour ||
        check.getUTCMinutes() !== minute ||
        check.getUTCSeconds() !== second
    ) {
        return NaN;
    }
    return check.getTime() - BEIJING_OFFSET_MS;
}

function fetchNetworkTimestampBounded(timeoutMs) {
    var limit = (typeof timeoutMs === "number" && timeoutMs > 200) ? timeoutMs : TIME_SYNC_HARD_TIMEOUT_MS;
    if (typeof threads === "undefined" || !threads || typeof threads.start !== "function") {
        return fetchNetworkTimestampMs();
    }
    var done = false;
    var resultTs = null;
    var worker = threads.start(function () {
        try {
            resultTs = fetchNetworkTimestampMs();
        } catch (e) {
            resultTs = null;
        } finally {
            done = true;
        }
    });
    var deadline = Date.now() + limit;
    while (!done && isRunning && Date.now() < deadline) {
        sleep(25);
    }
    if (!done) {
        try { worker.interrupt(); } catch (e) {}
        return null;
    }
    return resultTs;
}

function syncServerTimeOffset(attempts, fallbackOffset) {
    var sampleCount = attempts > 0 ? attempts : 3;
    var defaultOffset = (typeof fallbackOffset === "number" && !isNaN(fallbackOffset)) ? fallbackOffset : 0;
    var bestOffset = null;
    var bestRtt = Infinity;

    for (var i = 0; i < sampleCount; i++) {
        var t0 = Date.now();
        var serverTs = fetchNetworkTimestampBounded(TIME_SYNC_HARD_TIMEOUT_MS);
        var t1 = Date.now();
        if (serverTs !== null) {
            var rtt = t1 - t0;
            var offset = Math.round(serverTs - (t0 + t1) / 2);
            if (rtt < bestRtt) {
                bestRtt = rtt;
                bestOffset = offset;
            }
        }
        if (i < sampleCount - 1) {
            sleep(120);
        }
    }
    if (bestOffset !== null) {
        console.log("网络标准时间校准成功，时钟偏差：" + bestOffset + "ms（最低 RTT：" + bestRtt + "ms）");
        return bestOffset;
    }
    console.warn("网络校时超时或失败，降级使用" + (defaultOffset === 0 ? "本机时钟" : "上次偏差(" + defaultOffset + "ms)"));
    return defaultOffset;
}

function fetchNetworkTimestampMs() {
    // 优先毫秒级北京时间标准接口，失败兜底票星球自身 HTTP Date 头
    try {
        var res = http.get("https://mtop.damai.cn/gw/mtop.common.getTimestamp/", {
            headers: { "Accept": "application/json" }
        });
        if (res && res.statusCode === 200 && res.body) {
            var parsed = JSON.parse(res.body.string());
            if (parsed && parsed.data && parsed.data.t != null) {
                var ts = Number(parsed.data.t);
                if (!isNaN(ts) && ts > 0) {
                    return ts;
                }
            }
        }
    } catch (e) {
        // 降级到票星球 HTTP Date
    }
    try {
        var r2 = http.get("https://m.piaoxingqiu.com/");
        if (r2 && r2.headers) {
            var dateStr = r2.headers["Date"] || r2.headers["date"];
            if (dateStr) {
                var dMs = Date.parse(String(dateStr));
                if (!isNaN(dMs) && dMs > 0) {
                    return dMs;
                }
            }
        }
    } catch (e2) {
        // ignore
    }
    return null;
}

function extractPageTitleFromSnapshot(snapshot) {
    if (!snapshot || !snapshot.items || snapshot.items.length === 0) {
        return "";
    }
    var maxY = Math.round(((snapshot.screen && snapshot.screen.h) ? snapshot.screen.h : DEFAULT_SCREEN_H) * 0.25);
    var fallbackTitle = "";
    for (var i = 0; i < snapshot.items.length; i++) {
        var it = snapshot.items[i];
        if (it.clickable || it.cy > maxY || !it.label) {
            continue;
        }
        var lb = String(it.label).trim();
        if (lb.length < 6 || lb.length > 64) {
            continue;
        }
        if (lb.indexOf("|") !== -1 || PRE_OPEN_TIME_REGEX.test(lb)) {
            continue;
        }
        if (lb.indexOf("【") !== -1) {
            return lb;
        }
        if (!fallbackTitle) {
            fallbackTitle = lb;
        }
    }
    return fallbackTitle;
}

function titlesRoughlyMatch(actualTitle, expectedTitle) {
    if (!actualTitle || !expectedTitle) {
        return true;
    }
    var a = String(actualTitle).replace(/\s+/g, "");
    var b = String(expectedTitle).replace(/\s+/g, "");
    if (!a || !b) {
        return true;
    }
    return a.indexOf(b) !== -1 || b.indexOf(a) !== -1;
}

/**
 * 倒计时待机期间低频页面就绪度检查（纯函数，不执行任何点击）：
 * 明确告知用户当前是否已切回票星球、停在详情页/票档准备页是否合法、以及演出标题是否与配置一致
 */
function inspectStandbyPageReadiness(snapshot, expectedEventTitle) {
    if (!snapshot || (!snapshot.hasPxqNodes && snapshot.pkg !== PXQ_PACKAGE_NAME)) {
        var curPkg = (snapshot && snapshot.pkg) ? snapshot.pkg : "未知";
        return {
            code: "NOT_PXQ",
            ready: false,
            title: "",
            shortText: "⏳ 未切回票星球(" + curPkg + ")",
            detailText: "【⏳ 待切回】当前未检测到票星球前台（" + curPkg + "），请通过多任务切回票星球目标演出页！"
        };
    }

    var detected = detectCurrentState(snapshot);
    var pageTitle = extractPageTitleFromSnapshot(snapshot);
    var titleMismatch = !titlesRoughlyMatch(pageTitle, expectedEventTitle);

    if (detected.state === STATE_IDLE && detected.isPreOpen) {
        var isPrepareSku = findFirstMatchingNode(snapshot, SKU_TIER_HEADERS, true) !== null;
        var pageKind = isPrepareSku ? "票档准备页" : "演出详情页";
        var btnText = detected.preOpenLabel || "抢票准备";
        if (titleMismatch) {
            return {
                code: "PREOPEN_TITLE_MISMATCH",
                ready: false,
                title: pageTitle,
                shortText: "⚠️ 演出不一致(" + pageKind + ")",
                detailText: "【⚠️ 演出页不一致】当前页为「" + pageTitle + "」，但已选目标是「" + expectedEventTitle + "」，请确认是否停错演出！"
            };
        }
        return {
            code: isPrepareSku ? "READY_PREOPEN_SKU" : "READY_PREOPEN_DETAIL",
            ready: true,
            title: pageTitle,
            shortText: "✅ 票星球" + pageKind + "(待开抢·" + btnText + ")",
            detailText: "【✅ 页面已就绪】票星球「" + pageKind + "（待开抢）」| 按钮：" + btnText +
                (pageTitle ? (" | 演出：" + pageTitle) : "") +
                (isPrepareSku ? "（停在此页也可开抢，也可点左上角返回停在详情页）" : "")
        };
    }

    if (detected.state === STATE_DETAIL_CTA) {
        if (titleMismatch) {
            return {
                code: "DETAIL_TITLE_MISMATCH",
                ready: false,
                title: pageTitle,
                shortText: "⚠️ 在售演出不一致",
                detailText: "【⚠️ 演出页不一致】当前在售页为「" + pageTitle + "」，与配置目标「" + expectedEventTitle + "」不同，请确认！"
            };
        }
        return {
            code: "READY_DETAIL_ONSALE",
            ready: true,
            title: pageTitle,
            shortText: "✅ 票星球详情页(已开售·" + detected.label + ")",
            detailText: "【✅ 页面已就绪】票星球「演出详情页（已开售）」| 按钮：" + detected.label +
                (pageTitle ? (" | 演出：" + pageTitle) : "") + "，到点将立即开抢！"
        };
    }

    if (detected.state === STATE_SKU_SELECT) {
        if (titleMismatch) {
            return {
                code: "SKU_TITLE_MISMATCH",
                ready: false,
                title: pageTitle,
                shortText: "⚠️ 票档页演出不一致",
                detailText: "【⚠️ 演出页不一致】当前票档页为「" + pageTitle + "」，与配置目标「" + expectedEventTitle + "」不同，请确认！"
            };
        }
        return {
            code: "READY_SKU_ONSALE",
            ready: true,
            title: pageTitle,
            shortText: "✅ 票星球票档页(已开售·" + detected.label + ")",
            detailText: "【✅ 页面已就绪】票星球「场次/票档页（已开售）」| 按钮：" + detected.label +
                (pageTitle ? (" | 演出：" + pageTitle) : "") + "，到点将直接选档提交！"
        };
    }

    if (detected.state === STATE_ORDER_CONFIRM) {
        return {
            code: "READY_ORDER",
            ready: true,
            title: pageTitle,
            shortText: "✅ 票星球确认订单页",
            detailText: "【✅ 页面状态】当前位于票星球「确认订单页」，到点将自动核验观演人并继续！"
        };
    }

    if (detected.state === STATE_IDLE && detected.isSoldOut) {
        return {
            code: "SOLD_OUT",
            ready: false,
            title: pageTitle,
            shortText: "⚠️ 当前页显示售罄/缺货",
            detailText: "【⚠️ 页面提醒】当前页面显示「售罄/缺货」，请确认是否停对了目标演出或开售场次！"
        };
    }

    return {
        code: "WRONG_PXQ_PAGE",
        ready: false,
        title: pageTitle,
        shortText: "⚠️ 在票星球但未进目标演出页",
        detailText: "【⚠️ 页面不对】当前在票星球，但未检测到「抢票准备/开售倒计时/立即购买」按钮，请进入目标演出详情页！"
    };
}

function waitUntilStart(startTimestamp, initialOffset, expectedEventTitle) {
    var timeOffset = initialOffset;
    var initialRemaining = startTimestamp - (Date.now() + timeOffset);
    // 提前到开抢前 15 秒做二次精校（留足 13 秒安全余量，且带 1.8 秒硬超时，绝对不会卡死错过开抢！）
    var resynced = initialRemaining <= 18000;
    var lastLogAt = 0;
    var lastCheckAt = 0;
    var lastWakeRefreshAt = Date.now();
    var lastStandby = null;
    var lastStandbyCode = "";
    var cachedScreen = getScreenSize();

    // 若距离开抢 > 3 秒，启动倒计时时先做一次即时页面校验，让用户立刻知道当前页面是否正确
    if (initialRemaining > 3000) {
        lastStandby = inspectStandbyPageReadiness(capturePxqSnapshot(cachedScreen), expectedEventTitle);
        lastStandbyCode = lastStandby.code;
        lastCheckAt = Date.now();
        console.log(lastStandby.detailText);
    }

    while (isRunning) {
        var remaining = startTimestamp - (Date.now() + timeOffset);
        if (remaining <= 0) {
            break;
        }
        var nowMs = Date.now();

        // 长倒计时每 15 分钟续期一次防息屏，避免提前超过 30 分钟启动后中途锁屏
        if (remaining > 60000 && (nowMs - lastWakeRefreshAt >= 15 * 60 * 1000)) {
            lastWakeRefreshAt = nowMs;
            keepScreenAwakeSafe(30 * 60 * 1000);
        }

        if (!resynced && remaining <= 15000) {
            resynced = true;
            timeOffset = syncServerTimeOffset(1, timeOffset);
            // 二次精校后做最后一次页面就绪确认，此后最后 ~14 秒不再查询 UI 保证零抖动精准触发
            lastStandby = inspectStandbyPageReadiness(capturePxqSnapshot(cachedScreen), expectedEventTitle);
            lastStandbyCode = lastStandby.code;
            console.log("最后 15 秒冲刺准备！当前页面：" + lastStandby.shortText);
            if (!lastStandby.ready) {
                console.warn(lastStandby.detailText);
            }
            continue;
        }

        // 仅在距离开抢 > 18 秒时低频巡检当前页面（未就绪每 2 秒，已就绪每 5 秒），状态一变立即播报
        if (remaining > 18000) {
            var checkInterval = (lastStandby && lastStandby.ready) ? 5000 : 2000;
            if (nowMs - lastCheckAt >= checkInterval) {
                lastCheckAt = nowMs;
                lastStandby = inspectStandbyPageReadiness(capturePxqSnapshot(cachedScreen), expectedEventTitle);
                if (lastStandby.code !== lastStandbyCode) {
                    lastStandbyCode = lastStandby.code;
                    if (lastStandby.ready) {
                        console.log(lastStandby.detailText);
                    } else {
                        console.warn(lastStandby.detailText);
                    }
                }
            }
        }

        if (remaining > 60000) {
            if (nowMs - lastLogAt >= 30000) {
                lastLogAt = nowMs;
                console.log("距离开抢还剩约 " + Math.ceil(remaining / 1000) + " 秒... | 页面：" +
                    (lastStandby ? lastStandby.shortText : "待检测"));
            }
            sleep(2000);
        } else if (remaining > 18000) {
            if (nowMs - lastLogAt >= 10000) {
                lastLogAt = nowMs;
                console.log("距离开抢还剩约 " + Math.ceil(remaining / 1000) + " 秒... | 页面：" +
                    (lastStandby ? lastStandby.shortText : "待检测"));
            }
            sleep(1000);
        } else if (remaining > 2000) {
            sleep(150);
        } else if (remaining > 200) {
            sleep(30);
        } else if (remaining > 20) {
            sleep(8);
        } else {
            sleep(1);
        }
    }
    return timeOffset;
}

// ==================== 通用工具、响铃与清理 ====================

function isExternalPackageName(pkg) {
    if (!pkg) {
        return true;
    }
    if (pkg === PXQ_PACKAGE_NAME) {
        return true;
    }
    if (OWN_PACKAGE_NAME && pkg === OWN_PACKAGE_NAME) {
        return false;
    }
    var lowerPkg = String(pkg).toLowerCase();
    if (lowerPkg.indexOf("autojs") !== -1 || lowerPkg.indexOf("autoxjs") !== -1) {
        return false;
    }
    return true;
}

function isExternalNodeFast(node) {
    if (!node) {
        return false;
    }
    try {
        return isExternalPackageName(node.packageName());
    } catch (e) {
        return false;
    }
}

function isExternalNode(node) {
    return isExternalNodeFast(node);
}

function getNodeLabel(node) {
    if (!node) {
        return "";
    }
    try {
        var d = node.desc();
        if (d != null && String(d).trim() !== "") {
            return String(d).trim();
        }
        var t = node.text();
        if (t != null && String(t).trim() !== "") {
            return String(t).trim();
        }
    } catch (e) {
        return "";
    }
    return "";
}

function getBoundsSafe(node) {
    if (!node) {
        return null;
    }
    try {
        return node.bounds();
    } catch (e) {
        return null;
    }
}

function isNegativeContextText(label) {
    return containsAnyKeyword(String(label || ""), NEGATIVE_CONTEXT_KEYWORDS);
}

function isForbiddenCongestionText(label) {
    return containsAnyKeyword(String(label || ""), FORBIDDEN_CONGESTION_KEYWORDS);
}

function getSafeTicketCount() {
    var n = parseInt(ticketCount, 10);
    return (!isNaN(n) && n >= 1 && n <= 10) ? n : 1;
}

function getScreenSize() {
    if (cachedScreenSize) {
        return cachedScreenSize;
    }
    var w = 0, h = 0;
    try {
        w = device.width || 0;
        h = device.height || 0;
    } catch (e) {
        w = 0;
        h = 0;
    }
    if (w > 0 && h > 0) {
        cachedScreenSize = { w: w, h: h };
        return cachedScreenSize;
    }
    return { w: DEFAULT_SCREEN_W, h: DEFAULT_SCREEN_H };
}

function dockConsoleTopLeft(screen) {
    try {
        if (typeof console.setSize === "function" && typeof console.setPosition === "function") {
            console.setSize(Math.round(screen.w * 0.56), Math.round(screen.h * 0.22));
            console.setPosition(0, Math.round(screen.h * 0.04));
        }
    } catch (e) {
        // ignore
    }
}

function getProportionalPoint(overrideX, overrideY, ratioX, ratioY, screenW, screenH) {
    var x = overrideX > 0 ? Math.round(overrideX) : Math.round(screenW * ratioX);
    var y = overrideY > 0 ? Math.round(overrideY) : Math.round(screenH * ratioY);
    return { x: clampInt(x, 1, screenW - 2), y: clampInt(y, 1, screenH - 2) };
}

function applyClickJitter(x, y, jitterPx, screenW, screenH, boundsRect) {
    var j = jitterPx > 0 ? Math.floor(jitterPx) : 0;
    var dx = j > 0 ? (Math.floor(Math.random() * (j * 2 + 1)) - j) : 0;
    var dy = j > 0 ? (Math.floor(Math.random() * (j * 2 + 1)) - j) : 0;
    var minX = 1, maxX = screenW - 2, minY = 1, maxY = screenH - 2;
    if (boundsRect && boundsRect.right - boundsRect.left > 4) {
        minX = Math.max(minX, boundsRect.left + 2);
        maxX = Math.min(maxX, boundsRect.right - 2);
    }
    if (boundsRect && boundsRect.bottom - boundsRect.top > 4) {
        minY = Math.max(minY, boundsRect.top + 2);
        maxY = Math.min(maxY, boundsRect.bottom - 2);
    }
    if (minX > maxX) { minX = 1; maxX = screenW - 2; }
    if (minY > maxY) { minY = 1; maxY = screenH - 2; }
    return { x: clampInt(Math.round(x) + dx, minX, maxX), y: clampInt(Math.round(y) + dy, minY, maxY) };
}

function clampInt(val, minVal, maxVal) {
    if (val < minVal) return minVal;
    if (val > maxVal) return maxVal;
    return val;
}

function paceWithJitter(baseMs, maxExtraMs) {
    var extra = maxExtraMs > 0 ? Math.floor(Math.random() * (maxExtraMs + 1)) : 0;
    return baseMs + extra;
}

function splitNonEmpty(str) {
    if (str == null) return [];
    var parts = String(str).split(/[,，]/);
    var out = [];
    for (var i = 0; i < parts.length; i++) {
        var s = parts[i].trim();
        if (s.length > 0 && out.indexOf(s) === -1) {
            out.push(s);
        }
    }
    return out;
}

function convertToTime(timestamp) {
    var ts = Number(timestamp);
    if (isNaN(ts)) return "";
    var d = new Date(ts + BEIJING_OFFSET_MS);
    return d.getUTCFullYear() + "-" + padZero(d.getUTCMonth() + 1, 2) + "-" + padZero(d.getUTCDate(), 2) + " " +
        padZero(d.getUTCHours(), 2) + ":" + padZero(d.getUTCMinutes(), 2) + ":" + padZero(d.getUTCSeconds(), 2) + "." +
        padZero(d.getUTCMilliseconds(), 3);
}

function padZero(v, w) {
    var s = String(v);
    while (s.length < w) s = "0" + s;
    return s;
}

function getCurrentPackageSafe() {
    try { return String(currentPackage() || ""); } catch (e) { return ""; }
}

function formatErr(e) {
    return (e && e.message) ? String(e.message) : String(e);
}

function notifyPaymentReached(reason) {
    vibrateSafe(1200);
    if (webHookNoticeUrl && String(webHookNoticeUrl).trim().length > 0) {
        sendWebhookNotice("【票星球抢票成功锁单】已进入支付流程(" + reason + ")，请尽快在手机上完成付款！");
    }
    if (isRingingBell) {
        ringingBell(RING_DURATION_MS, null);
    }
}

function notifyManualHandoff(message) {
    vibrateSafe(800);
    if (isRingingBell) {
        ringingBell(ALERT_RING_DURATION_MS, null);
    }
    console.log("【人工接管提示】" + message);
}

function sendWebhookNotice(content) {
    var url = String(webHookNoticeUrl || "").trim();
    if (!url) return;
    try {
        var lowerUrl = url.toLowerCase();
        var payload = (lowerUrl.indexOf("qyapi.weixin.qq.com") !== -1 || lowerUrl.indexOf("oapi.dingtalk.com") !== -1)
            ? { msgtype: "text", text: { content: content } }
            : { msg_type: "text", content: { text: content } };
        var res = http.postJson(url, payload, {
            headers: { "Content-Type": "application/json", "Accept": "application/json" }
        });
        console.log("Webhook 推送完成：" + (res && res.body ? res.body.string() : "无响应"));
    } catch (e) {
        console.warn("Webhook 推送失败：" + formatErr(e));
    }
}

function vibrateSafe(ms) {
    try { device.vibrate(ms || 800); } catch (e) {}
}

function keepScreenAwakeSafe(ms) {
    try {
        if (typeof device !== "undefined" && device && typeof device.keepScreenOn === "function") {
            device.keepScreenOn(ms || (30 * 60 * 1000));
        }
    } catch (e) {}
}

function cancelKeepScreenAwakeSafe() {
    try {
        if (typeof device !== "undefined" && device && typeof device.cancelKeepingAwake === "function") {
            device.cancelKeepingAwake();
        }
    } catch (e) {}
}

function ringingBell(durationMs, stopPredicate) {
    var playDuration = durationMs > 0 ? durationMs : RING_DURATION_MS;
    var mp = null;
    try {
        var uri = android.media.RingtoneManager.getDefaultUri(android.media.RingtoneManager.TYPE_RINGTONE) ||
            android.media.RingtoneManager.getDefaultUri(android.media.RingtoneManager.TYPE_NOTIFICATION);
        if (!uri) {
            vibrateSafe(1000);
            return;
        }
        mp = new android.media.MediaPlayer();
        activeMediaPlayers.push(mp);
        mp.setDataSource(context, uri);
        mp.setLooping(true);
        mp.prepare();
        mp.start();
        var deadline = Date.now() + playDuration;
        while (isRunning && Date.now() < deadline) {
            if (typeof stopPredicate === "function") {
                try { if (stopPredicate()) break; } catch (pe) {}
            }
            sleep(200);
        }
    } catch (e) {
        console.warn("响铃失败，降级震动：" + formatErr(e));
        vibrateSafe(1000);
    } finally {
        releaseSingleMediaPlayer(mp);
    }
}

function releaseSingleMediaPlayer(mp) {
    if (!mp) return;
    try { if (mp.isPlaying()) mp.stop(); } catch (e) {}
    try { mp.release(); } catch (e) {}
    var idx = activeMediaPlayers.indexOf(mp);
    if (idx !== -1) activeMediaPlayers.splice(idx, 1);
}

function cleanupAll() {
    isRunning = false;
    cancelKeepScreenAwakeSafe();
    while (activeMediaPlayers.length > 0) {
        releaseSingleMediaPlayer(activeMediaPlayers.pop());
    }
    try { threads.shutDownAll(); } catch (e) {}
}
