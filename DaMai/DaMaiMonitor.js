/**
 * 大麦回流余票监控脚本（无障碍优先 + 底部裁剪 OCR 可选兜底）
 * 适配设备：vivo X200 Pro（1260×2800，Android 15 / OriginOS 5）及主流 Android 机型
 * 运行环境：AutoX.js v6.5.8（Mozilla Rhino JS 引擎）
 *
 * vivo X200 Pro（Android 15 / OriginOS 5）使用前必读：
 * 1. 解除受限设置：桌面长按 AutoX.js -> 应用信息 -> 右上角「更多」-> 允许受限制的设置；
 * 2. 开启必要权限：无障碍服务、悬浮窗、「后台弹出界面」，并在电池 -> 后台耗电管理中设为「允许后台高耗电」，多任务界面加锁防杀；
 * 3. 悬浮窗停靠位置：运行后请将 AutoX.js 悬浮控制台缩小并停靠在屏幕【左上角】，切勿遮挡大麦底部按钮区域
 *    （Android 15 悬浮窗遮挡保护可能拦截触摸，同时避免遮挡底部 OCR 裁剪识别区域）；
 * 4. 截图权限说明：默认 enableOcrFallback = false（无障碍优先，不会弹出 Android 15 录屏授权框）；
 *    若某版本大麦把底部按钮隐藏在无障碍树外，可将 enableOcrFallback 改为 true，
 *    在 Android 15 MediaProjection 弹窗中务必选择【整个屏幕】（不要选「共享单个应用」）；
 * 5. 演练建议：首次使用请先将下方 isDebug 设为 true，在任意在售演出详情页观察识别日志
 *    （调试模式绝不会执行 autoTapOnAvailable 自动点击），确认无误后再改回 isDebug = false；
 * 6. 合规说明：脚本仅用于合法余票状态监测与提醒，不含任何滑块/人机验证绕过逻辑；
 *    一旦检测到安全验证弹窗，会立即暂停刷新并响铃震动提示人工处理。
 */

// ==================== 用户配置区 ====================

// 启动时是否自动拉起大麦 App：
// false（默认，推荐）= 避免 app.launchApp("大麦") 触发大麦开屏广告并把已打开的演出详情页重置回首页；请运行后通过多任务切回大麦详情页
const autoLaunchApp = false;

// 是否开启底部 25% 裁剪 OCR 兜底：
// true（默认，大麦 v9.0+ 必需）= 实机验证大麦 9.0.40 将详情页底部按钮封装在 SafeTextView 内并对无障碍树隐藏文字，
//                              开启后在无障碍读不到按钮文案时自动裁剪底部 25% 做中文 OCR（约 75ms/次，授权弹窗请务必选「整个屏幕」）
// false                       = 仅使用无障碍树（仅适用于未隐藏底部文案的旧版大麦）
const enableOcrFallback = true;

// 检测到有票时是否自动点击一次底部购票按钮：
// false（默认，风险最低）= 纯只读监控告警（响铃 + 震动 + 可选 Webhook/邮件）
// true                   = 检测到可购 CTA 时自动点击一次，并立即提醒人工接管后续选档/观演人/支付
// 注意：isDebug = true 调试模式下，无论此处配置为何值都绝不会执行自动点击
const autoTapOnAvailable = false;

// 随机下拉刷新间隔范围（毫秒），默认 5~10 秒，避免高频刷新触发风控
const minPollIntervalMs = 5000;
const maxPollIntervalMs = 10000;

// 检测到余票或安全验证时是否响铃提醒
const isRingingBell = true;
// 单次响铃时长（毫秒）
const ringDurationMs = 10000;
// 告警冷却时间（毫秒），防止连续轮询重复响铃/推送刷屏（默认 60 秒）
const alertCooldownMs = 60000;

// 可选 Webhook 通知地址（支持飞书 / 企业微信 / 钉钉机器人，留空则不推送）
const webHookNoticeUrl = "";

// 可选 ticket-notice 邮件通知配置（三项全部填写后生效，任意留空则自动跳过）
// 示例地址格式："http://<你的服务IP或域名>:8080/notice/email"
const emailNoticeApiUrl = "";
const myEmailAddr = "";
const emailSecret = "";
// 邮件限流：达到上限后进入冷静期（基于时间戳判断，不创建常驻定时器）
const maxSendBeforePause = 2;
const emailPauseDurationMs = 600000;

// 调试诊断模式：
// true  = 打印底部无障碍节点文案 / OCR 识别文案与判定结果，且绝不执行 autoTapOnAvailable 点击与外部推送
// false = 正式监控模式
const isDebug = false;

// ==================== 内部常量与状态 ====================

// 底部可购 CTA 关键词（大麦详情页开售/回流态）
const BUY_CTA_KEYWORDS = [
    "立即购买",
    "立即购票",
    "立即抢购",
    "立即预订",
    "特惠购票"
];

// 底部缺货/未开售/不可购状态关键词（命中任一即判定当前无票或未开售，防止正文误报）
const SOLD_OUT_KEYWORDS = [
    "缺货登记",
    "已售罄",
    "无票",
    "即将开抢",
    "预约抢票",
    "已预约",
    "已添加日历",
    "已下架",
    "已结束"
];
const PRE_OPEN_SELL_TIME_REGEX = /^\s*\d{1,2}月\d{1,2}日[\s\d:：]*开抢\s*$/;
const DAMAI_PACKAGE_NAME = "cn.damai";
const DAMAI_DETAIL_BUY_CONTAINER_ID = "trade_project_detail_purchase_status_bar_container_fl";
const DAMAI_COUNTDOWN_LAYOUT_ID = "id_new_project_normal_count_down_layout";
const DAMAI_COUNTDOWN_SELL_TIME_ID = "id_project_count_sell_time";
const DAMAI_SKU_BUY_BTN_ID = "btn_buy_view";
const DAMAI_ORDER_TITLE_ID = "order_activity_title";

// 正文说明/否定语境关键词（用于过滤购票须知、攻略等非按钮文案）
const NEGATIVE_CONTEXT_KEYWORDS = [
    "不可购买",
    "无法购买",
    "暂不可售",
    "购票须知",
    "抢票攻略",
    "服务说明",
    "购票说明",
    "退换政策",
    "已售完",
    "暂无余票",
    "请点击",
    "点击立即"
];

// 安全验证 / 滑块弹窗关键词（命中后立即暂停刷新并提醒人工接管，严禁任何自动绕过）
const CAPTCHA_KEYWORDS = [
    "安全验证",
    "拖动滑块",
    "滑动验证",
    "拼图验证",
    "人机验证",
    "请完成验证"
];

// 结账 / 支付 / 选座页面强特征关键词（仅匹配明确下单/收银/选座文案，排除详情页常见的“实名观演人/支付宝/微信支付”等说明与活动文案）
const CHECKOUT_OR_PAYMENT_KEYWORDS = [
    "收银台",
    "确认支付",
    "立即付款",
    "选择支付方式",
    "提交订单",
    "立即提交",
    "确认购买",
    "确认订单",
    "确认选座",
    "请选择座位"
];

// 底部区域起始比例（仅检查屏幕底部 25%，兼顾无障碍筛选与 OCR 裁剪）
const BOTTOM_REGION_START_RATIO = 0.75;
// 按钮文案最大合理长度（过滤长段落说明文案）
const MAX_CTA_LABEL_LENGTH = 36;
// 结账/支付/选座控件文案最大长度上限（避免演出详情页长段购票须知误触发暂停）
const MAX_CHECKOUT_LABEL_LENGTH = 24;
// SKU 弹窗标识文案最大长度上限
const MAX_SKU_LABEL_LENGTH = 12;
// 下拉刷新后等待页面重新渲染的时长（毫秒）
const POST_SWIPE_SETTLE_MS = 900;
// 底部右侧主购票按钮比例兜底坐标（vivo X200 Pro + 大麦 v9.0.40 实机校准）
const FALLBACK_CTA_X_RATIO = 0.633;
const FALLBACK_CTA_Y_RATIO = 0.938;
const TAP_JITTER_PX = 4;

var OWN_PACKAGE_NAME = "";
try {
    var rawOwnPkg = context.getPackageName();
    OWN_PACKAGE_NAME = rawOwnPkg ? String(rawOwnPkg) : "";
} catch (e) {
    OWN_PACKAGE_NAME = "";
}

var isRunning = true;
var screenCaptureRequested = false;
var screenCaptureReady = false;
var lastTicketAlertTime = 0;
var lastCaptchaAlertTime = 0;
var lastAutoTapTime = 0;
var emailSendCount = 0;
var emailPausedUntil = 0;
var activeMediaPlayers = [];

// ==================== 启动初始化 ====================

// 检查无障碍服务是否启用，未启用时自动跳转系统设置并等待启用
auto.waitFor();

if (autoLaunchApp) {
    try {
        app.launchApp("大麦");
    } catch (e) {
        console.warn("自动启动大麦失败，请手动切回大麦演出详情页：" + formatError(e));
    }
}

openConsole();
console.setTitle("大麦余票监控", "#ff11ee00", 30);

events.on("exit", function () {
    cleanupAll();
});

main();

// ==================== 主监控循环 ====================

function main() {
    var screen = getScreenSize();
    dockConsoleTopLeft(screen);
    console.log("启动大麦回流余票监控 | 分辨率: " + screen.width + "x" + screen.height +
        " | OCR兜底: " + enableOcrFallback +
        " | 自动点入: " + autoTapOnAvailable +
        " | 调试模式: " + isDebug);
    console.log("提示：vivo X200 Pro / OriginOS 5-6 已尝试自动停靠控制台至左上角，请勿遮挡大麦底部按钮区域。");
    console.log("请通过多任务切回目标演出的大麦详情页（离开大麦前台时会自动暂停下拉刷新）...");

    if (enableOcrFallback) {
        initScreenCaptureOnce();
    }

    var pollRound = 0;
    var lastForegroundPaused = false;
    try {
        while (isRunning) {
            // 0. 前台守卫：当前不在大麦 App（例如在 AutoX.js、桌面或锁屏）时暂停检测与下拉刷新，防止误刷其他应用
            var curPkg = getCurrentPackageSafe();
            if (curPkg && curPkg !== DAMAI_PACKAGE_NAME) {
                if (!lastForegroundPaused) {
                    lastForegroundPaused = true;
                    console.log("当前位于「" + curPkg + "」而非大麦前台，暂停监控与下拉刷新，等待切回大麦详情页...");
                }
                sleepInterruptible(1000);
                continue;
            }
            if (lastForegroundPaused) {
                lastForegroundPaused = false;
                console.log("已切回大麦前台，恢复余票监控...");
                sleepInterruptible(500);
            }

            pollRound++;

            // 1. 优先检查全屏安全验证 / 滑块弹窗：命中即刻停刷并提醒人工处理
            var captchaKw = detectCaptchaKeyword();
            if (captchaKw) {
                handleCaptchaPause(captchaKw);
                continue;
            }

            // 2. 检查是否已位于支付/下单/选座页面：避免下拉刷新打断人工接管
            var checkoutReason = detectCheckoutOrPaymentState();
            if (checkoutReason) {
                console.log("检测到已处于下单/支付/选座页面[" + checkoutReason + "]，暂停下拉刷新等待人工操作...");
                waitUntilCheckoutCleared();
                continue;
            }

            // 3. 混合余票检测（无障碍优先 -> 无结果时按需走底部 25% 裁剪 OCR 兜底）
            var detectResult = detectRestockState(pollRound);
            if (!isRunning) {
                break;
            }

            if (detectResult.state === "captcha") {
                handleCaptchaPause(detectResult.captchaKeyword || "安全验证", detectResult.source === "ocr");
                continue;
            }

            if (detectResult.available) {
                handleAvailableTicket(detectResult);
            } else if (isDebug || pollRound === 1 || pollRound % 10 === 0) {
                if (detectResult.state === "sold_out") {
                    console.log("[第" + pollRound + "轮] 当前无票/未开售[" + detectResult.soldOutKeyword + "]（来源：" + detectResult.source + "）");
                } else {
                    console.log("[第" + pollRound + "轮] 未在底部识别到明确购票/缺货按钮（来源：" + detectResult.source + "）");
                }
            }

            // 4. 随机间隔休眠（可响应脚本退出立即中断）
            var waitMs = randomInterval(minPollIntervalMs, maxPollIntervalMs);
            if (isDebug) {
                console.log("[第" + pollRound + "轮] 等待 " + waitMs + "ms 后下拉刷新...");
            }
            sleepInterruptible(waitMs);
            if (!isRunning) {
                break;
            }

            // 5. 刷新前再次复核前台应用、验证码与结账态，确认安全后再按屏幕比例下拉刷新
            var preSwipePkg = getCurrentPackageSafe();
            if (preSwipePkg && preSwipePkg !== DAMAI_PACKAGE_NAME) {
                continue;
            }
            var preSwipeCaptcha = detectCaptchaKeyword();
            if (preSwipeCaptcha) {
                handleCaptchaPause(preSwipeCaptcha);
                continue;
            }
            if (detectCheckoutOrPaymentState()) {
                continue;
            }

            performPullToRefresh();
            sleepInterruptible(POST_SWIPE_SETTLE_MS);
        }
    } catch (e) {
        console.error("监控主循环发生异常：" + formatError(e));
    } finally {
        cleanupAll();
    }
    console.log("大麦余票监控已退出");
}

// ==================== 纯辅助判定与配置函数 ====================

function formatError(e) {
    if (e === null || typeof e === "undefined") {
        return "未知错误";
    }
    try {
        if (typeof e === "object" && e.message) {
            return String(e.message);
        }
        return String(e);
    } catch (inner) {
        return "异常对象无法序列化";
    }
}

function normalizeLabel(raw) {
    if (raw === null || typeof raw === "undefined") {
        return "";
    }
    return String(raw).replace(/[\r\n\t]+/g, " ").replace(/\s+/g, " ").trim();
}

function findFirstKeyword(text, keywords) {
    if (!text || !keywords || !keywords.length) {
        return "";
    }
    for (var i = 0; i < keywords.length; i++) {
        var kw = keywords[i];
        if (kw && text.indexOf(kw) !== -1) {
            return kw;
        }
    }
    return "";
}

function splitOcrLines(rawText) {
    var result = [];
    if (rawText === null || typeof rawText === "undefined") {
        return result;
    }
    var lines = String(rawText).split(/[\r\n]+/);
    for (var i = 0; i < lines.length; i++) {
        var cleaned = normalizeLabel(lines[i]);
        if (cleaned.length > 0) {
            result.push(cleaned);
        }
    }
    return result;
}

/**
 * 综合评估屏幕底部 25% 区域的候选文案（无障碍节点文案与 OCR 文本行共用此规则）：
 * 优先级：安全验证 > 缺货/未开售状态 > 有效可购 CTA > 无明确按钮
 */
function evaluateCtaTexts(texts) {
    var emptyResult = {
        state: "none",
        available: false,
        matchedKeyword: "",
        matchedText: "",
        matchedIndex: -1,
        soldOutKeyword: "",
        captchaKeyword: ""
    };
    if (!texts || !texts.length) {
        return emptyResult;
    }

    var soldOutKeyword = "";
    var soldOutText = "";
    var soldOutIndex = -1;
    var buyKeyword = "";
    var buyText = "";
    var buyIndex = -1;

    for (var i = 0; i < texts.length; i++) {
        var label = normalizeLabel(texts[i]);
        if (!label) {
            continue;
        }

        // 安全验证最高优先级，不受文案长度限制
        var capKw = findFirstKeyword(label, CAPTCHA_KEYWORDS);
        if (capKw) {
            return {
                state: "captcha",
                available: false,
                matchedKeyword: "",
                matchedText: label,
                matchedIndex: i,
                soldOutKeyword: "",
                captchaKeyword: capKw
            };
        }

        // 过长段落通常为演出详情说明或购票须知，不作为底部 CTA 按钮判定
        if (label.length > MAX_CTA_LABEL_LENGTH) {
            continue;
        }

        var soldKw = findFirstKeyword(label, SOLD_OUT_KEYWORDS);
        if (!soldKw && PRE_OPEN_SELL_TIME_REGEX.test(label)) {
            soldKw = label;
        }
        if (soldKw) {
            if (!soldOutKeyword) {
                soldOutKeyword = soldKw;
                soldOutText = label;
                soldOutIndex = i;
            }
            continue;
        }

        // 过滤包含否定语境或引导说明文案的条目
        if (findFirstKeyword(label, NEGATIVE_CONTEXT_KEYWORDS)) {
            continue;
        }

        var ctaKw = findFirstKeyword(label, BUY_CTA_KEYWORDS);
        if (ctaKw && !buyKeyword) {
            buyKeyword = ctaKw;
            buyText = label;
            buyIndex = i;
        }
    }

    // 底部区域明确出现缺货/未开售按钮时，抑制任何疑似误报的购买关键词
    if (soldOutKeyword) {
        return {
            state: "sold_out",
            available: false,
            matchedKeyword: "",
            matchedText: soldOutText,
            matchedIndex: soldOutIndex,
            soldOutKeyword: soldOutKeyword,
            captchaKeyword: ""
        };
    }

    if (buyKeyword) {
        return {
            state: "available",
            available: true,
            matchedKeyword: buyKeyword,
            matchedText: buyText,
            matchedIndex: buyIndex,
            soldOutKeyword: "",
            captchaKeyword: ""
        };
    }

    return emptyResult;
}

function isCheckoutOrPaymentLabel(rawLabel) {
    var label = normalizeLabel(rawLabel);
    if (!label || label.length > MAX_CHECKOUT_LABEL_LENGTH) {
        return "";
    }
    if (findFirstKeyword(label, NEGATIVE_CONTEXT_KEYWORDS)) {
        return "";
    }
    return findFirstKeyword(label, CHECKOUT_OR_PAYMENT_KEYWORDS);
}

function shouldTriggerAlert(lastAlertAt, nowMs, cooldownMs) {
    var cd = (typeof cooldownMs === "number" && cooldownMs >= 0) ? cooldownMs : 0;
    if (!lastAlertAt || lastAlertAt <= 0) {
        return true;
    }
    return (nowMs - lastAlertAt) >= cd;
}

function isEmailConfigValid(apiUrl, emailAddr, secret) {
    var u = normalizeLabel(apiUrl);
    var addr = normalizeLabel(emailAddr);
    var sec = normalizeLabel(secret);
    return Boolean(
        u.length > 0 &&
        addr.length > 5 &&
        addr.indexOf("@") !== -1 &&
        sec.length > 0
    );
}

function isEmailConfigured() {
    return isEmailConfigValid(emailNoticeApiUrl, myEmailAddr, emailSecret);
}

function isWebhookConfigured() {
    return normalizeLabel(webHookNoticeUrl).length > 0;
}

function buildWebhookPayload(url, content) {
    var targetUrl = normalizeLabel(url);
    if (targetUrl.indexOf("qyapi.weixin.qq.com") !== -1 || targetUrl.indexOf("oapi.dingtalk.com") !== -1) {
        return {
            msgtype: "text",
            text: {
                content: content
            }
        };
    }
    return {
        msg_type: "text",
        content: {
            text: content
        }
    };
}

function getBottomCropRect(imgWidth, imgHeight) {
    var w = Number(imgWidth);
    var h = Number(imgHeight);
    if (isNaN(w) || isNaN(h) || w <= 0 || h <= 0) {
        return null;
    }
    var cropY = Math.floor(h * BOTTOM_REGION_START_RATIO);
    var cropH = h - cropY;
    if (cropH <= 0) {
        return null;
    }
    return {
        x: 0,
        y: cropY,
        width: w,
        height: cropH
    };
}

function randomInt(minVal, maxVal) {
    var low = Math.ceil(minVal);
    var high = Math.floor(maxVal);
    if (high <= low) {
        return low;
    }
    return Math.floor(Math.random() * (high - low + 1)) + low;
}

function clamp(val, minVal, maxVal) {
    if (val < minVal) {
        return minVal;
    }
    if (val > maxVal) {
        return maxVal;
    }
    return val;
}

function randomInterval(minMs, maxMs) {
    var low = Number(minMs);
    var high = Number(maxMs);
    if (isNaN(low) || low < 1000) {
        low = 5000;
    }
    if (isNaN(high) || high < low) {
        high = low;
    }
    return randomInt(low, high);
}

function getPullRefreshSwipeCoords(screenW, screenH) {
    var w = (Number(screenW) > 0) ? Number(screenW) : 1260;
    var h = (Number(screenH) > 0) ? Number(screenH) : 2800;
    var jitterX = Math.round(w * 0.02);
    var jitterY = Math.round(h * 0.008);

    var minX = Math.round(w * 0.15);
    var maxX = Math.round(w * 0.85);
    var minY = Math.round(h * 0.18);
    var maxY = Math.round(h * 0.78);

    var startX = clamp(Math.round(w * 0.5) + randomInt(-jitterX, jitterX), minX, maxX);
    var endX = clamp(startX + randomInt(-Math.max(4, Math.round(jitterX * 0.5)), Math.max(4, Math.round(jitterX * 0.5))), minX, maxX);
    var startY = clamp(Math.round(h * 0.27) + randomInt(-jitterY, jitterY), minY, maxY);
    var endY = clamp(Math.round(h * 0.62) + randomInt(-jitterY, jitterY), startY + Math.round(h * 0.2), maxY);

    return {
        startX: startX,
        startY: startY,
        endX: endX,
        endY: endY,
        duration: randomInt(480, 680)
    };
}

// ==================== 无障碍节点与页面状态检测 ====================

function getScreenSize() {
    var w = 1260;
    var h = 2800;
    try {
        if (device.width > 0) {
            w = device.width;
        }
        if (device.height > 0) {
            h = device.height;
        }
    } catch (e) {
        // 回退默认分辨率比例基准
    }
    return { width: w, height: h };
}

function dockConsoleTopLeft(screen) {
    try {
        if (typeof console.setSize === "function" && typeof console.setPosition === "function") {
            var sw = screen && screen.width > 0 ? screen.width : 1260;
            var sh = screen && screen.height > 0 ? screen.height : 2800;
            console.setSize(Math.round(sw * 0.56), Math.round(sh * 0.22));
            console.setPosition(0, Math.round(sh * 0.04));
        }
    } catch (e) {
        // 忽略不支持动态调整尺寸/位置的 AutoX.js 版本
    }
}

function getCurrentPackageSafe() {
    try {
        var pkg = currentPackage();
        return pkg ? String(pkg) : "";
    } catch (e) {
        return "";
    }
}

function isExternalNode(node) {
    if (!node) {
        return false;
    }
    try {
        if (!OWN_PACKAGE_NAME) {
            return true;
        }
        var pkg = node.packageName();
        return !pkg || String(pkg) !== OWN_PACKAGE_NAME;
    } catch (e) {
        return false;
    }
}

function isNodeInBottomRegion(node, screen) {
    if (!node) {
        return false;
    }
    try {
        var rect = node.bounds();
        if (!rect || rect.width() <= 0 || rect.height() <= 0) {
            return false;
        }
        var cx = rect.centerX();
        var cy = rect.centerY();
        var bottomTop = Math.floor(screen.height * BOTTOM_REGION_START_RATIO);
        return cx >= 0 && cx <= screen.width && cy >= bottomTop && cy <= screen.height;
    } catch (e) {
        return false;
    }
}

function getNodeLabel(node) {
    if (!node) {
        return "";
    }
    var parts = [];
    try {
        var t = normalizeLabel(node.text());
        if (t) {
            parts.push(t);
        }
    } catch (e) {
        // ignore
    }
    try {
        var d = normalizeLabel(node.desc());
        if (d && parts.indexOf(d) === -1) {
            parts.push(d);
        }
    } catch (e) {
        // ignore
    }
    return parts.join(" ");
}

function findExternalNode(selector) {
    try {
        var nodes = selector.find();
        if (!nodes) {
            return null;
        }
        for (var i = 0; i < nodes.length; i++) {
            var node = nodes[i];
            if (node && isExternalNode(node)) {
                return node;
            }
        }
    } catch (e) {
        // 忽略界面切换瞬间产生的节点失效异常
    }
    return null;
}

function hasExternalMatch(selector) {
    return findExternalNode(selector) != null;
}

function findShortExternalNode(selector, maxLen, excludeNegativeContext) {
    var limit = (typeof maxLen === "number" && maxLen > 0) ? maxLen : MAX_CHECKOUT_LABEL_LENGTH;
    try {
        var nodes = selector.find();
        if (!nodes) {
            return null;
        }
        for (var i = 0; i < nodes.length; i++) {
            var node = nodes[i];
            if (!node || !isExternalNode(node)) {
                continue;
            }
            var label = getNodeLabel(node);
            if (!label || label.length > limit) {
                continue;
            }
            if (excludeNegativeContext && findFirstKeyword(label, NEGATIVE_CONTEXT_KEYWORDS)) {
                continue;
            }
            return node;
        }
    } catch (e) {
        // 忽略界面切换瞬间产生的节点失效异常
    }
    return null;
}

function hasShortExternalMatch(selector, maxLen, excludeNegativeContext) {
    return findShortExternalNode(selector, maxLen, excludeNegativeContext) != null;
}

function detectCaptchaKeyword() {
    for (var i = 0; i < CAPTCHA_KEYWORDS.length; i++) {
        var kw = CAPTCHA_KEYWORDS[i];
        if (hasExternalMatch(textContains(kw)) || hasExternalMatch(descContains(kw))) {
            return kw;
        }
    }
    return "";
}

function isExternalPaymentApp() {
    var pkg = getCurrentPackageSafe();
    return pkg === "com.tencent.mm" || pkg === "com.eg.android.AlipayGphone";
}

function findVisibleExternalByIdEndsWith(idSuffix, minHeight) {
    if (!idSuffix) {
        return null;
    }
    var minH = (typeof minHeight === "number" && minHeight > 0) ? minHeight : 4;
    var screen = getScreenSize();
    try {
        var nodes = idEndsWith(idSuffix).find();
        if (!nodes) {
            return null;
        }
        for (var i = 0; i < nodes.length; i++) {
            var node = nodes[i];
            if (!node || !isExternalNode(node)) {
                continue;
            }
            var rect = node.bounds();
            if (!rect || rect.width() <= 4 || rect.height() < minH) {
                continue;
            }
            var cx = rect.centerX();
            var cy = rect.centerY();
            if (cx >= 0 && cx <= screen.width && cy >= 0 && cy <= screen.height) {
                return node;
            }
        }
    } catch (e) {
        // 忽略界面切换瞬间异常
    }
    return null;
}

function isSkuSheetVisible() {
    var hasConfirmBtn = findVisibleExternalByIdEndsWith(DAMAI_SKU_BUY_BTN_ID, 20) !== null ||
        hasShortExternalMatch(text("确定"), MAX_CHECKOUT_LABEL_LENGTH, false) ||
        hasShortExternalMatch(desc("确定"), MAX_CHECKOUT_LABEL_LENGTH, false) ||
        hasShortExternalMatch(text("确认"), MAX_CHECKOUT_LABEL_LENGTH, false) ||
        hasShortExternalMatch(desc("确认"), MAX_CHECKOUT_LABEL_LENGTH, false);
    if (!hasConfirmBtn) {
        return false;
    }
    var hasQuantity = hasShortExternalMatch(text("购买数量"), MAX_SKU_LABEL_LENGTH, true) ||
        hasShortExternalMatch(desc("购买数量"), MAX_SKU_LABEL_LENGTH, true) ||
        hasShortExternalMatch(textContains("购买数量"), MAX_SKU_LABEL_LENGTH, true) ||
        hasShortExternalMatch(descContains("购买数量"), MAX_SKU_LABEL_LENGTH, true);
    if (hasQuantity) {
        return true;
    }
    var hasTier = hasShortExternalMatch(text("票档"), MAX_SKU_LABEL_LENGTH, true) ||
        hasShortExternalMatch(desc("票档"), MAX_SKU_LABEL_LENGTH, true) ||
        hasShortExternalMatch(textContains("票档"), MAX_SKU_LABEL_LENGTH, true) ||
        hasShortExternalMatch(descContains("票档"), MAX_SKU_LABEL_LENGTH, true);
    return hasTier;
}

function detectCheckoutOrPaymentState() {
    if (isExternalPaymentApp()) {
        return "外部支付应用(" + getCurrentPackageSafe() + ")";
    }
    if (findVisibleExternalByIdEndsWith(DAMAI_ORDER_TITLE_ID, 10) !== null) {
        return "确认购买页";
    }
    for (var i = 0; i < CHECKOUT_OR_PAYMENT_KEYWORDS.length; i++) {
        var kw = CHECKOUT_OR_PAYMENT_KEYWORDS[i];
        var selectors = [textContains(kw), descContains(kw)];
        for (var s = 0; s < selectors.length; s++) {
            var node = findShortExternalNode(selectors[s], MAX_CHECKOUT_LABEL_LENGTH, true);
            if (node) {
                var matched = isCheckoutOrPaymentLabel(getNodeLabel(node));
                if (matched) {
                    return matched;
                }
            }
        }
    }
    if (isSkuSheetVisible()) {
        return "场次/票档选择页";
    }
    return "";
}

/**
 * 收集目标应用在屏幕底部 25% 区域内与状态关键词匹配的无障碍节点
 */
function collectBottomKeywordNodes(keywords, screen) {
    var entries = [];
    var seenKeys = [];
    for (var i = 0; i < keywords.length; i++) {
        var kw = keywords[i];
        var selectors = [textContains(kw), descContains(kw)];
        for (var s = 0; s < selectors.length; s++) {
            var nodes = null;
            try {
                nodes = selectors[s].find();
            } catch (e) {
                nodes = null;
            }
            if (!nodes) {
                continue;
            }
            for (var j = 0; j < nodes.length; j++) {
                try {
                    var node = nodes[j];
                    if (!node || !isExternalNode(node) || !isNodeInBottomRegion(node, screen)) {
                        continue;
                    }
                    var label = getNodeLabel(node);
                    if (!label) {
                        continue;
                    }
                    var rect = node.bounds();
                    if (!rect) {
                        continue;
                    }
                    var dedupeKey = label + "@" + rect.left + "," + rect.top + "," + rect.right + "," + rect.bottom;
                    if (seenKeys.indexOf(dedupeKey) !== -1) {
                        continue;
                    }
                    seenKeys.push(dedupeKey);
                    entries.push({
                        text: label,
                        node: node
                    });
                } catch (e) {
                    // 单个节点失效不影响其余节点扫描
                }
            }
        }
    }
    return entries;
}

/**
 * 调试诊断：收集底部 25% 区域的全部可见外部节点文案，便于排查改版或控件树隐藏问题
 */
function collectBottomDebugTexts(screen) {
    var texts = [];
    try {
        var bottomTop = Math.floor(screen.height * BOTTOM_REGION_START_RATIO);
        var nodes = boundsInside(0, bottomTop, screen.width, screen.height).find();
        if (!nodes) {
            return texts;
        }
        for (var i = 0; i < nodes.length; i++) {
            var node = nodes[i];
            if (!node || !isExternalNode(node)) {
                continue;
            }
            var label = getNodeLabel(node);
            if (label && texts.indexOf(label) === -1) {
                texts.push(label);
            }
        }
    } catch (e) {
        if (isDebug) {
            console.warn("收集底部调试节点文案失败：" + formatError(e));
        }
    }
    return texts;
}

function makeDetectResult(source, evalRes, matchedNode) {
    var ev = evalRes || {};
    return {
        source: source || "none",
        state: ev.state || "none",
        available: Boolean(ev.available),
        matchedKeyword: ev.matchedKeyword || "",
        matchedText: ev.matchedText || "",
        soldOutKeyword: ev.soldOutKeyword || "",
        captchaKeyword: ev.captchaKeyword || "",
        matchedNode: matchedNode || null
    };
}

function detectViaAccessibility(screen) {
    // 大麦 v9.0.40 倒计时未开抢态：优先通过真实倒计时容器识别，避免误判
    var sellTimeNode = findVisibleExternalByIdEndsWith(DAMAI_COUNTDOWN_SELL_TIME_ID, 8);
    var countdownLayout = findVisibleExternalByIdEndsWith(DAMAI_COUNTDOWN_LAYOUT_ID, 20);
    if (sellTimeNode || countdownLayout) {
        var cdLabel = sellTimeNode ? getNodeLabel(sellTimeNode) : "未开抢倒计时";
        if (isDebug) {
            console.log("[调试][无障碍倒计时容器] 命中未开抢态：" + cdLabel);
        }
        return makeDetectResult("accessibility", {
            state: "sold_out",
            available: false,
            matchedKeyword: "",
            matchedText: cdLabel,
            soldOutKeyword: cdLabel || "未开抢倒计时",
            captchaKeyword: ""
        }, null);
    }

    var combinedKeywords = SOLD_OUT_KEYWORDS.concat(BUY_CTA_KEYWORDS);
    var entries = collectBottomKeywordNodes(combinedKeywords, screen);
    var texts = [];
    for (var i = 0; i < entries.length; i++) {
        texts.push(entries[i].text);
    }

    var evalRes = evaluateCtaTexts(texts);
    var matchedNode = null;
    if (evalRes.matchedIndex >= 0 && evalRes.matchedIndex < entries.length) {
        matchedNode = entries[evalRes.matchedIndex].node;
    }

    if (isDebug) {
        var debugDump = texts.length > 0 ? texts : collectBottomDebugTexts(screen);
        console.log("[调试][无障碍底部25%] 识别文案: " + JSON.stringify(debugDump) +
            " -> 状态: " + evalRes.state +
            (evalRes.matchedKeyword ? (" | 命中可购: " + evalRes.matchedKeyword) : "") +
            (evalRes.soldOutKeyword ? (" | 命中缺货/等待: " + evalRes.soldOutKeyword) : ""));
        if (evalRes.state === "none" && !enableOcrFallback &&
            findVisibleExternalByIdEndsWith(DAMAI_DETAIL_BUY_CONTAINER_ID, 20) !== null) {
            console.warn("[提示] 检测到大麦 9.0+ SafeView 底部按钮容器但无障碍树无文案，如需监控余票请开启 enableOcrFallback = true（授权「整个屏幕」）！");
        }
    }

    return makeDetectResult("accessibility", evalRes, matchedNode);
}

// ==================== 底部 25% 裁剪 OCR 可选兜底 ====================

function initScreenCaptureOnce() {
    if (screenCaptureReady) {
        return true;
    }
    if (screenCaptureRequested) {
        return false;
    }
    screenCaptureRequested = true;
    console.log("已启用底部裁剪 OCR 兜底，正在申请竖屏截图权限（Android 15 弹窗请务必选择「整个屏幕」）...");
    try {
        if (requestScreenCapture(false)) {
            screenCaptureReady = true;
            console.log("竖屏截图权限申请成功");
            return true;
        }
        console.warn("竖屏截图权限申请失败，将自动回退为纯无障碍监控模式");
    } catch (e) {
        console.error("申请截图权限异常，将自动回退为纯无障碍监控模式：" + formatError(e));
    }
    return false;
}

function safeRecycleImage(bitmap) {
    if (!bitmap) {
        return;
    }
    try {
        bitmap.recycle();
    } catch (e) {
        // ignore recycle error
    }
}

function detectViaBottomOcr() {
    if (!enableOcrFallback || !screenCaptureReady) {
        return makeDetectResult("ocr-disabled", null, null);
    }

    var img = null;
    var cropped = null;
    try {
        img = captureScreen();
        if (!img) {
            console.warn("OCR 兜底截图为空，跳过本轮 OCR");
            return makeDetectResult("ocr", null, null);
        }

        var w = img.getWidth();
        var h = img.getHeight();
        var cropRect = getBottomCropRect(w, h);
        if (!cropRect) {
            return makeDetectResult("ocr", null, null);
        }

        cropped = images.clip(img, cropRect.x, cropRect.y, cropRect.width, cropRect.height);
        var ocrRaw = gmlkit.ocr(cropped, "zh");
        var ocrText = (ocrRaw && ocrRaw.text != null) ? String(ocrRaw.text) : "";
        var lines = splitOcrLines(ocrText);
        var evalRes = evaluateCtaTexts(lines);

        if (isDebug) {
            console.log("[调试][OCR底部25%] 裁剪区域(" + cropRect.x + "," + cropRect.y + "," +
                cropRect.width + "x" + cropRect.height + ") 识别文本: " + JSON.stringify(lines) +
                " -> 状态: " + evalRes.state);
        }

        return makeDetectResult("ocr", evalRes, null);
    } catch (e) {
        console.error("底部裁剪 OCR 识别异常：" + formatError(e));
        return makeDetectResult("ocr", null, null);
    } finally {
        // 仅回收 images.clip() 新创建的裁剪图；绝不能回收 captureScreen() 返回的 img，
        // 因为 AutoX.js v6 内部复用该缓存帧，手动 recycle 会导致画面无变化时后续轮次抛出 "image has been recycled"
        safeRecycleImage(cropped);
    }
}

/**
 * 混合检测策略：
 * 1) 始终优先无障碍检测底部 25% 区域；
 * 2) 仅当 enableOcrFallback = true 且无障碍未找到任何可购/缺货 CTA 时，才执行底部 25% 裁剪 OCR 兜底。
 */
function detectRestockState(pollRound) {
    var accRes = detectViaAccessibility(getScreenSize());
    if (accRes.state !== "none") {
        return accRes;
    }
    if (enableOcrFallback && screenCaptureReady) {
        if (isDebug) {
            console.log("[第" + pollRound + "轮] 无障碍未发现底部 CTA，触发底部 25% 裁剪 OCR 兜底...");
        }
        return detectViaBottomOcr();
    }
    return accRes;
}

// ==================== 交互、验证暂停与余票响应 ====================

function sleepInterruptible(totalMs) {
    var elapsed = 0;
    var target = totalMs > 0 ? totalMs : 0;
    while (elapsed < target && isRunning) {
        var remain = target - elapsed;
        var step = remain < 200 ? remain : 200;
        sleep(step);
        elapsed += step;
    }
}

function vibrateSafe(durationMs) {
    try {
        device.vibrate(durationMs || 800);
    } catch (e) {
        // ignore vibrate error
    }
}

function performPullToRefresh() {
    var screen = getScreenSize();
    var coords = getPullRefreshSwipeCoords(screen.width, screen.height);
    try {
        swipe(coords.startX, coords.startY, coords.endX, coords.endY, coords.duration);
        if (isDebug) {
            console.log("[调试] 下拉刷新 swipe(" + coords.startX + "," + coords.startY + " -> " +
                coords.endX + "," + coords.endY + ", " + coords.duration + "ms)");
        }
    } catch (e) {
        console.error("下拉刷新手势执行失败：" + formatError(e));
    }
}

function clickWidgetSafe(widget) {
    if (!widget) {
        return false;
    }
    var screen = getScreenSize();
    try {
        if (widget.clickable() && widget.click()) {
            return true;
        }
    } catch (e) {
        // 继续尝试可点击父容器或 bounds 坐标
    }

    // 向上查找最多 4 层可点击父容器（适配大麦 DinamicX 文本节点本身不可点、外层容器可点的结构）
    try {
        var cur = widget.parent();
        for (var depth = 0; depth < 4 && cur; depth++) {
            var pRect = cur.bounds();
            var reasonableBounds = pRect && pRect.width() > 0 && pRect.height() > 0 &&
                pRect.width() <= Math.round(screen.width * 0.96) &&
                pRect.height() <= Math.round(screen.height * 0.25);
            if (reasonableBounds && cur.clickable() && cur.click()) {
                return true;
            }
            cur = cur.parent();
        }
    } catch (e) {
        // 继续走坐标兜底
    }

    try {
        var rect = widget.bounds();
        if (rect && rect.width() > 0 && rect.height() > 0) {
            var x = clamp(rect.centerX() + randomInt(-TAP_JITTER_PX, TAP_JITTER_PX), 1, screen.width - 1);
            var y = clamp(rect.centerY() + randomInt(-TAP_JITTER_PX, TAP_JITTER_PX), 1, screen.height - 1);
            return click(x, y);
        }
    } catch (e) {
        console.warn("点击控件坐标失败：" + formatError(e));
    }
    return false;
}

function tapAvailableCta(detectResult) {
    if (isDebug) {
        // 防御性二次保护：调试模式绝不点击
        return false;
    }
    if (detectResult && detectResult.matchedNode) {
        if (clickWidgetSafe(detectResult.matchedNode)) {
            return true;
        }
    }
    // 大麦 v9.0.40 适配：优先读取底部主按钮容器的实时 bounds 中心点
    var containerNode = findVisibleExternalByIdEndsWith(DAMAI_DETAIL_BUY_CONTAINER_ID, 20);
    if (containerNode && clickWidgetSafe(containerNode)) {
        return true;
    }
    // 仅在 OCR-only 或节点瞬间失效时，点击一次按比例计算的底部主按钮区域
    var screen = getScreenSize();
    var tx = clamp(Math.round(screen.width * FALLBACK_CTA_X_RATIO) + randomInt(-TAP_JITTER_PX, TAP_JITTER_PX), 1, screen.width - 1);
    var ty = clamp(Math.round(screen.height * FALLBACK_CTA_Y_RATIO) + randomInt(-TAP_JITTER_PX, TAP_JITTER_PX), 1, screen.height - 1);
    try {
        if (typeof press === "function") {
            return press(tx, ty, randomInt(35, 65));
        }
        return click(tx, ty);
    } catch (e) {
        console.warn("底部 CTA 比例坐标点击失败：" + formatError(e));
        return false;
    }
}

function handleCaptchaPause(keyword, fromOcr) {
    console.warn("检测到安全验证/滑块弹窗[" + keyword + "]，已立即暂停刷新，请尽快手动完成验证！");
    var now = Date.now();
    if (shouldTriggerAlert(lastCaptchaAlertTime, now, alertCooldownMs)) {
        lastCaptchaAlertTime = now;
        vibrateSafe(1000);
        if (isRingingBell) {
            ringingBell(1, ringDurationMs);
        }
    }

    var waitSeconds = 0;
    while (isRunning) {
        sleepInterruptible(1000);
        if (!isRunning) {
            break;
        }
        waitSeconds++;
        var stillVisible = detectCaptchaKeyword();
        if (!stillVisible && fromOcr && enableOcrFallback && screenCaptureReady) {
            if (waitSeconds % 2 !== 0) {
                continue;
            }
            var ocrCheck = detectViaBottomOcr();
            if (ocrCheck.state === "captcha") {
                stillVisible = ocrCheck.captchaKeyword || "安全验证";
            }
        }
        if (!stillVisible) {
            console.log("安全验证弹窗已清除，等待页面稳定后恢复监控...");
            sleepInterruptible(1500);
            break;
        }
        if (waitSeconds % 15 === 0) {
            console.log("仍在等待手动完成安全验证[" + stillVisible + "]（已等待 " + waitSeconds + " 秒）...");
        }
    }
}

function waitUntilCheckoutCleared() {
    var waitSeconds = 0;
    while (isRunning) {
        sleepInterruptible(1000);
        if (!isRunning) {
            break;
        }
        waitSeconds++;
        var reason = detectCheckoutOrPaymentState();
        if (!reason) {
            console.log("已离开下单/支付页面，恢复余票监控");
            sleepInterruptible(1000);
            break;
        }
        if (waitSeconds % 20 === 0) {
            console.log("人工接管操作中[" + reason + "]，继续暂停刷新（已等待 " + waitSeconds + " 秒）...");
        }
    }
}

function handleAvailableTicket(detectResult) {
    var now = Date.now();
    var summary = "大麦检测到回流余票！命中按钮：" + detectResult.matchedKeyword +
        "（文案：" + detectResult.matchedText + "，来源：" + detectResult.source + "）";
    console.log("★★★ " + summary + " ★★★");

    if (isDebug) {
        if (autoTapOnAvailable) {
            console.log("调试模式(isDebug=true)：已禁止 autoTapOnAvailable 自动点击购票按钮");
        }
        console.log("调试模式(isDebug=true)：仅输出诊断日志，跳过外部 Webhook/邮件推送");
        return;
    }

    var tappedNow = false;
    if (autoTapOnAvailable && shouldTriggerAlert(lastAutoTapTime, now, alertCooldownMs)) {
        lastAutoTapTime = now;
        tappedNow = tapAvailableCta(detectResult);
        if (tappedNow) {
            console.log("已自动点击购票按钮，请立即接管确认选档/观演人与支付！");
        } else {
            console.warn("尝试自动点击购票按钮未成功，请立即手动点击购票！");
        }
    }

    if (shouldTriggerAlert(lastTicketAlertTime, now, alertCooldownMs)) {
        lastTicketAlertTime = now;
        vibrateSafe(1000);
        if (isRingingBell) {
            ringingBell(0, ringDurationMs);
        }
        if (isWebhookConfigured()) {
            webHookSend(summary + (tappedNow ? "（已自动点入，请立刻接管确认/支付）" : "，请尽快前往大麦购票！"));
        }
        if (isEmailConfigured()) {
            postEmail(myEmailAddr, "大麦余票监控通知！", summary + "，快冲！");
        }
    } else {
        var remainSec = Math.ceil((alertCooldownMs - (now - lastTicketAlertTime)) / 1000);
        if (remainSec < 0) {
            remainSec = 0;
        }
        console.log("告警冷却中（剩余约 " + remainSec + " 秒），跳过重复响铃与消息推送");
    }

    if (tappedNow) {
        // 等待页面跳转，若出现安全验证或已进入下单/支付/选座页则暂停刷新直至人工完成
        sleepInterruptible(2000);
        var postTapCaptcha = detectCaptchaKeyword();
        if (postTapCaptcha) {
            handleCaptchaPause(postTapCaptcha, false);
        } else if (detectCheckoutOrPaymentState()) {
            waitUntilCheckoutCleared();
        }
    }
}

// ==================== 通知与响铃资源管理 ====================

function webHookSend(content) {
    if (!isWebhookConfigured()) {
        return false;
    }
    try {
        var url = normalizeLabel(webHookNoticeUrl);
        var payload = buildWebhookPayload(url, content);
        var res = http.postJson(url, payload, {
            headers: {
                "Content-Type": "application/json",
                "Accept": "application/json"
            }
        });
        var bodyText = (res && res.body) ? res.body.string() : "无响应体";
        console.log("Webhook 推送结果(HTTP " + (res ? res.statusCode : "?") + ")：" + bodyText);
        return Boolean(res && res.statusCode >= 200 && res.statusCode < 300);
    } catch (e) {
        console.error("Webhook 推送失败：" + formatError(e));
        return false;
    }
}

function canSendEmail(nowMs) {
    if (!isEmailConfigured()) {
        return false;
    }
    if (maxSendBeforePause <= 0) {
        return false;
    }
    var now = (typeof nowMs === "number") ? nowMs : Date.now();
    if (emailPausedUntil > 0) {
        if (now < emailPausedUntil) {
            return false;
        }
        // 冷静期已结束，基于时间戳重置计数（无定时器泄漏）
        emailSendCount = 0;
        emailPausedUntil = 0;
    }
    return emailSendCount < maxSendBeforePause;
}

function postEmail(toAddr, subject, content) {
    var targetAddr = normalizeLabel(toAddr);
    if (!isEmailConfigured() || !targetAddr) {
        return false;
    }
    var now = Date.now();
    if (!canSendEmail(now)) {
        var remainMin = emailPausedUntil > now ? Math.ceil((emailPausedUntil - now) / 60000) : 0;
        console.log("邮件通知处于限流暂停期（剩余约 " + remainMin + " 分钟），跳过本次发送");
        return false;
    }

    try {
        var res = http.postJson(normalizeLabel(emailNoticeApiUrl), {
            addr: targetAddr,
            title: subject,
            content: content
        }, {
            headers: {
                "Content-Type": "application/json",
                "Accept": "application/json",
                "Authentication": normalizeLabel(emailSecret)
            }
        });
        if (res && res.statusCode == 200) {
            emailSendCount++;
            console.log("邮件提醒发送成功（本周期已发 " + emailSendCount + "/" + maxSendBeforePause + "）");
            if (emailSendCount >= maxSendBeforePause) {
                emailPausedUntil = Date.now() + emailPauseDurationMs;
                console.log("已达到邮件发送上限，暂停邮件推送 " + Math.round(emailPauseDurationMs / 60000) + " 分钟");
            }
            return true;
        }
        var errBody = (res && res.body) ? res.body.string() : "无响应体";
        console.warn("邮件提醒发送失败(HTTP " + (res ? res.statusCode : "?") + ")：" + errBody);
        return false;
    } catch (e) {
        console.error("邮件提醒发送异常：" + formatError(e));
        return false;
    }
}

function releaseMediaPlayer(mp) {
    if (!mp) {
        return;
    }
    try {
        if (mp.isPlaying()) {
            mp.stop();
        }
    } catch (e) {
        // ignore stop error
    }
    try {
        mp.release();
    } catch (e) {
        // ignore release error
    }
    var idx = activeMediaPlayers.indexOf(mp);
    if (idx !== -1) {
        activeMediaPlayers.splice(idx, 1);
    }
}

function releaseAllMediaPlayers() {
    var snapshot = activeMediaPlayers.slice();
    activeMediaPlayers = [];
    for (var i = 0; i < snapshot.length; i++) {
        var mp = snapshot[i];
        if (!mp) {
            continue;
        }
        try {
            if (mp.isPlaying()) {
                mp.stop();
            }
        } catch (e) {
            // ignore
        }
        try {
            mp.release();
        } catch (e) {
            // ignore
        }
    }
}

function resolveRingtoneUri(ringType) {
    var rm = android.media.RingtoneManager;
    var preferred = rm.TYPE_RINGTONE;
    if (ringType === 1) {
        preferred = rm.TYPE_ALARM;
    } else if (ringType === 2) {
        preferred = rm.TYPE_NOTIFICATION;
    }
    var uri = rm.getDefaultUri(preferred);
    if (!uri) {
        uri = rm.getDefaultUri(rm.TYPE_ALARM);
    }
    if (!uri) {
        uri = rm.getDefaultUri(rm.TYPE_NOTIFICATION);
    }
    return uri;
}

function ringingBell(ringType, durationMs) {
    var playDuration = (typeof durationMs === "number" && durationMs > 0) ? durationMs : ringDurationMs;
    // 启动新响铃前释放旧实例，避免 MediaPlayer 堆积泄漏
    releaseAllMediaPlayers();

    var mp = null;
    try {
        var uri = resolveRingtoneUri(ringType);
        if (!uri) {
            console.warn("未获取到系统默认提示音 URI，改用震动提醒");
            vibrateSafe(1200);
            return null;
        }
        mp = new android.media.MediaPlayer();
        activeMediaPlayers.push(mp);
        mp.setDataSource(context, uri);
        mp.setLooping(true);
        mp.prepare();
        console.log("播放余票/告警提示音...");
        mp.start();

        var localMp = mp;
        threads.start(function () {
            try {
                sleepInterruptible(playDuration);
            } catch (e) {
                // 线程被中断时静默清理
            } finally {
                releaseMediaPlayer(localMp);
            }
        });
        return mp;
    } catch (e) {
        console.warn("播放提示音失败，改用震动提醒：" + formatError(e));
        releaseMediaPlayer(mp);
        vibrateSafe(1200);
        return null;
    }
}

function cleanupAll() {
    isRunning = false;
    releaseAllMediaPlayers();
    try {
        threads.shutDownAll();
    } catch (e) {
        // ignore thread shutdown errors
    }
}
