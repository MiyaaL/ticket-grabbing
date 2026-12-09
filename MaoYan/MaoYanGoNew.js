/**
 * 猫眼卡点抢票脚本（已适配 vivo X200 Pro：1260×2800，Android 15 / OriginOS 5）
 *
 * 运行环境：AutoX.js v6.5.8（Mozilla Rhino 引擎）
 *
 * vivo X200 Pro（Android 15 / OriginOS 5）使用前必读：
 * 1. 解除受限设置：桌面长按 AutoX.js -> 应用信息 -> 右上角「更多」-> 允许受限制的设置；
 * 2. 开启权限：设置 -> 快捷与辅助 -> 无障碍 -> 开启 AutoX.js 无障碍服务，并授予悬浮窗权限；
 * 3. 后台保活：电池 -> 后台耗电管理 -> 将 AutoX.js 设为「允许后台高耗电」，并在多任务列表加锁防杀；
 * 4. 抢前演练：建议先将下方 isDebug 设为 true，在测试场次完整演练流程（演练模式不会点击支付按钮），
 *    确认无误后再改回 isDebug = false 正式抢票。
 */

// 检查无障碍服务是否已经启用，如果没有启用则跳转到无障碍服务启用界面，并等待无障碍服务启动；当无障碍服务启动后脚本会继续运行。
auto.waitFor();
// 打开猫眼app
app.launchApp("猫眼");
openConsole();
console.setTitle("猫眼 go!", "#ff11ee00", 30);

// ==================== 用户配置区 ====================

// 是否开启调试演练模式：
// true  = 演练模式（跳过预约校验、模拟点击票档，到达提交/支付页后不点击支付按钮）
// false = 正式抢票模式
var isDebug = false;

// 是否强制要求检测到“已预约/已填写/抢票准备”状态（页面文案改版导致误判时可改为 false）
const requirePreBook = true;

// 到达支付页（微信支付/支付宝/收银台等）时是否响铃提醒
const isRingingBell = true;
// 响铃持续时长（毫秒）
const RING_DURATION_MS = 8000;

// 确认按钮备用像素坐标：默认 0 表示按当前设备分辨率自动等比计算
// 仅在动态查找“确认”控件失败时才会使用备用坐标；vivo X200 Pro (1260×2800) 自动对应约 (1024, 2640)
// 如需手动指定像素坐标（可在开发者选项开启“指针位置”获取），填写正整数即可覆盖比例计算
const ConfirmX = 0;
const ConfirmY = 0;
const CONFIRM_X_RATIO = 0.813;
const CONFIRM_Y_RATIO = 0.943;

// 调试模式下模拟选择票档的坐标：默认 0 表示按屏幕比例自动适配（1260×2800 下约 242, 1365）
const debugTicketClickX = 0;
const debugTicketClickY = 0;
const DEBUG_TICKET_X_RATIO = 0.192;
const DEBUG_TICKET_Y_RATIO = 0.4875;

// 轮询与点击节奏控制（避免无休眠死循环导致 CPU 飙升或无障碍服务假死）
const WAIT_POLL_INTERVAL_MS = 20;
const CONFIRM_CLICK_INTERVAL_MS = 60;
const PAY_CLICK_INTERVAL_MS = 80;

// 最大尝试次数上限（防止遇到滑块验证、售罄弹窗时无限盲点）
const maxConfirmAttempts = 200;
const maxPayAttempts = 120;
// 检测到滑块/安全验证弹窗时单次最长等待手动处理时间（毫秒）
const CAPTCHA_WAIT_TIMEOUT_MS = 20000;

// ==================== 内部常量与状态 ====================

const OPEN_BUTTON_TEXTS = ["立即预订", "立即购票", "特惠购票"];
const PRE_BOOK_KEYWORDS = ["已预约", "已 预 约", "已填写", "抢票准备"];
const PRE_BOOK_REGEX = /[\s\S]*已\s*预\s*约[\s\S]*/;
const PAY_BUTTON_TEXTS = ["立即支付", "提交订单", "去支付", "确认支付"];
const PAY_BUTTON_REGEX = /^(立即支付|提交订单|去支付|确认支付)(\s*[¥￥(（]*\s*\d+(\.\d+)?\s*[元)）]*)?$/;
const PAYMENT_PAGE_KEYWORDS = ["微信支付", "支付宝", "确认支付", "立即付款", "收银台"];
const CAPTCHA_KEYWORDS = ["安全验证", "请完成验证", "拖动滑块", "滑动验证", "拼图验证", "人机验证"];

var OWN_PACKAGE_NAME = "";
try {
    OWN_PACKAGE_NAME = context.getPackageName() || "";
} catch (e) {
    OWN_PACKAGE_NAME = "";
}

var refreshRunning = false;
var refreshThread = null;
var activeMediaPlayer = null;

events.on("exit", function () {
    cleanupAll();
});

main();

function main() {
    var confirmFallbackPoint = getConfirmFallbackPoint();
    var debugTicketPoint = getDebugTicketPoint();
    var screenW = device.width || 1260;
    var screenH = device.height || 2800;

    console.log("开始猫眼抢票! 屏幕分辨率: " + screenW + "x" + screenH +
        "，备用确认坐标: (" + confirmFallbackPoint.x + ", " + confirmFallbackPoint.y + ")" +
        "，调试模式: " + isDebug);

    try {
        var isPreBook = hasPreBookState(2000);
        console.log("界面是否已预约/已完成抢票准备：" + isPreBook);
        if (!isPreBook && !isDebug) {
            if (requirePreBook) {
                console.log("未检测到预约/抢票准备状态，请先在猫眼演出详情页提前填写预约信息！");
                console.log("提示：若页面文案改版导致误判，可将顶部 requirePreBook 改为 false 后重试；若已开票，请到票档页使用 MaoYanMonitor.js。");
                return;
            }
            console.log("警告：未检测到预约状态，但 requirePreBook=false，将继续等待开抢...");
        }

        startRefreshThread();

        console.log("等待开抢...");
        while (true) {
            var openBtnInfo = findOpeningButton();
            if (openBtnInfo) {
                if (clickWidget(openBtnInfo.node)) {
                    console.log("已点击开抢按钮：" + openBtnInfo.label);
                    break;
                }
            }
            sleep(WAIT_POLL_INTERVAL_MS);
        }

        console.log("①准备确认购票");
        var reachedPayPhase = false;
        var confirmCaptchaWaits = 0;
        var confirmAbortedByCaptcha = false;

        for (var cnt = 0; cnt < maxConfirmAttempts; cnt++) {
            if (isExternalPaymentApp() || findPayButton() != null) {
                reachedPayPhase = true;
                break;
            }

            var captchaState = handleCaptchaIfVisible(confirmCaptchaWaits);
            if (captchaState === -1) {
                confirmAbortedByCaptcha = true;
                break;
            }
            if (captchaState === 1) {
                confirmCaptchaWaits++;
                continue;
            }

            if (isDebug && cnt % 5 === 0) {
                // 调试模式：模拟选择票档（模拟已预约后自动选中票档）
                click(debugTicketPoint.x, debugTicketPoint.y);
                sleep(50);
            }

            clickConfirmOnce(confirmFallbackPoint);
            sleep(CONFIRM_CLICK_INTERVAL_MS);

            if (isExternalPaymentApp() || findPayButton() != null) {
                reachedPayPhase = true;
                break;
            }
            if (cnt % 20 === 0) {
                log("已点击确认次数：" + (cnt + 1) + "/" + maxConfirmAttempts);
            }
        }

        if (!reachedPayPhase) {
            if (!confirmAbortedByCaptcha) {
                console.log("已达到最大确认点击次数(" + maxConfirmAttempts + ")，仍未检测到支付提交按钮。可能遇到滑块验证、票档已售罄或页面异常，请手动接管处理！");
            }
            return;
        }

        console.log("②准备确认支付");
        if (isDebug) {
            console.log("调试模式(isDebug=true)，已到达提交/支付页，不点击支付按钮");
            return;
        }

        var payCaptchaWaits = 0;
        var payAbortedByCaptcha = false;
        var payCnt = 0;
        for (; payCnt < maxPayAttempts; payCnt++) {
            if (isExternalPaymentApp()) {
                console.log("已跳转至外部支付应用，停止自动点击");
                break;
            }

            var payCaptchaState = handleCaptchaIfVisible(payCaptchaWaits);
            if (payCaptchaState === -1) {
                payAbortedByCaptcha = true;
                break;
            }
            if (payCaptchaState === 1) {
                payCaptchaWaits++;
                continue;
            }

            var payBtn = findPayButton();
            if (!payBtn) {
                // 短暂等待以确认提交按钮是否已消失（可能正在跳转支付页）
                sleep(150);
                if (!findPayButton()) {
                    break;
                }
                continue;
            }

            clickWidget(payBtn);
            sleep(PAY_CLICK_INTERVAL_MS);
            if (payCnt % 20 === 0) {
                log("已点击支付次数：" + (payCnt + 1) + "/" + maxPayAttempts);
            }
        }

        if (!payAbortedByCaptcha && payCnt >= maxPayAttempts) {
            console.log("已达到最大支付点击次数(" + maxPayAttempts + ")，可能遇到验证拦截、库存不足或网络拥堵，请手动操作！");
        }

        // 点击流程结束后先停止自动刷新线程，避免误点支付页元素
        stopRefreshThread();

        console.log("等待确认是否进入支付页面...");
        if (waitForPaymentPage(5000)) {
            console.log("已进入支付页面，请尽快完成支付！");
            if (isRingingBell) {
                ringingBell(RING_DURATION_MS);
            }
        } else {
            console.log("未自动检测到支付收银台，请查看手机屏幕确认订单状态。");
        }
    } finally {
        cleanupAll();
    }

    console.log("结束");
}

function getConfirmFallbackPoint() {
    var w = device.width || 1260;
    var h = device.height || 2800;
    return {
        x: ConfirmX > 0 ? ConfirmX : Math.round(w * CONFIRM_X_RATIO),
        y: ConfirmY > 0 ? ConfirmY : Math.round(h * CONFIRM_Y_RATIO)
    };
}

function getDebugTicketPoint() {
    var w = device.width || 1260;
    var h = device.height || 2800;
    return {
        x: debugTicketClickX > 0 ? debugTicketClickX : Math.round(w * DEBUG_TICKET_X_RATIO),
        y: debugTicketClickY > 0 ? debugTicketClickY : Math.round(h * DEBUG_TICKET_Y_RATIO)
    };
}

function clickWidget(widget) {
    if (!widget) {
        return false;
    }
    try {
        if (widget.clickable() && widget.click()) {
            return true;
        }
        var b = widget.bounds();
        if (b && b.width() > 0 && b.height() > 0) {
            return click(b.centerX(), b.centerY());
        }
    } catch (e) {
        // 控件节点可能在界面切换瞬间失效，交给调用方处理
    }
    return false;
}

/**
 * 查找目标应用内的控件节点，自动排除 AutoX.js 自身悬浮控制台日志窗口，避免误匹配自身输出文案
 */
function findExternalNode(selector) {
    var nodes = selector.find();
    var matched = null;
    nodes.forEach(function (node) {
        if (matched || !node) {
            return;
        }
        try {
            if (!OWN_PACKAGE_NAME || node.packageName() !== OWN_PACKAGE_NAME) {
                matched = node;
            }
        } catch (e) {
            // 忽略切换瞬间失效的节点
        }
    });
    return matched;
}

function hasExternalMatch(selector) {
    return findExternalNode(selector) != null;
}

function hasPreBookState(timeoutMs) {
    var deadline = Date.now() + timeoutMs;
    while (true) {
        if (hasExternalMatch(textMatches(PRE_BOOK_REGEX)) || hasExternalMatch(descMatches(PRE_BOOK_REGEX))) {
            return true;
        }
        for (var i = 0; i < PRE_BOOK_KEYWORDS.length; i++) {
            var kw = PRE_BOOK_KEYWORDS[i];
            if (hasExternalMatch(textContains(kw)) || hasExternalMatch(descContains(kw))) {
                return true;
            }
        }
        if (Date.now() >= deadline) {
            return false;
        }
        sleep(100);
    }
}

function findOpeningButton() {
    for (var i = 0; i < OPEN_BUTTON_TEXTS.length; i++) {
        var label = OPEN_BUTTON_TEXTS[i];
        var node = findExternalNode(text(label)) || findExternalNode(desc(label));
        if (node) {
            return { label: label, node: node };
        }
    }
    return null;
}

function findConfirmButton() {
    return findExternalNode(text("确认")) || findExternalNode(desc("确认"));
}

/**
 * 单轮仅执行一次确认点击：优先动态点击“确认”控件，未找到或点击失败时才降级为按屏幕比例计算的坐标点击
 */
function clickConfirmOnce(fallbackPoint) {
    var confirmBtn = findConfirmButton();
    if (confirmBtn && clickWidget(confirmBtn)) {
        return "widget";
    }
    click(fallbackPoint.x, fallbackPoint.y);
    return "coord";
}

/**
 * 精确匹配提交订单/支付按钮，避免 className("android.widget.Button") 误命中弹窗或无关按钮
 */
function findPayButton() {
    for (var i = 0; i < PAY_BUTTON_TEXTS.length; i++) {
        var label = PAY_BUTTON_TEXTS[i];
        var exactBtn = findExternalNode(text(label)) || findExternalNode(desc(label));
        if (exactBtn) {
            return exactBtn;
        }
        var widgetBtn = findExternalNode(className("android.widget.Button").textContains(label)) ||
            findExternalNode(className("android.widget.Button").descContains(label));
        if (widgetBtn) {
            return widgetBtn;
        }
    }
    return findExternalNode(textMatches(PAY_BUTTON_REGEX)) || findExternalNode(descMatches(PAY_BUTTON_REGEX));
}

function isExternalPaymentApp() {
    try {
        var pkg = currentPackage();
        return pkg === "com.tencent.mm" || pkg === "com.eg.android.AlipayGphone";
    } catch (e) {
        return false;
    }
}

function isPaymentPageReached() {
    if (isExternalPaymentApp()) {
        return true;
    }
    for (var i = 0; i < PAYMENT_PAGE_KEYWORDS.length; i++) {
        var kw = PAYMENT_PAGE_KEYWORDS[i];
        if (hasExternalMatch(textContains(kw)) || hasExternalMatch(descContains(kw))) {
            return true;
        }
    }
    return false;
}

function waitForPaymentPage(timeoutMs) {
    var deadline = Date.now() + timeoutMs;
    while (true) {
        if (isPaymentPageReached()) {
            return true;
        }
        if (Date.now() >= deadline) {
            return false;
        }
        sleep(200);
    }
}

function isCaptchaVisible() {
    for (var i = 0; i < CAPTCHA_KEYWORDS.length; i++) {
        var kw = CAPTCHA_KEYWORDS[i];
        if (hasExternalMatch(textContains(kw)) || hasExternalMatch(descContains(kw))) {
            return true;
        }
    }
    return false;
}

/**
 * 检测到滑块/安全验证时暂停自动点击并提示用户手动完成：
 * 返回 0 = 无验证弹窗；1 = 用户已完成验证可继续；-1 = 超时或超过等待次数，中止当前循环
 */
function handleCaptchaIfVisible(waitCountSoFar) {
    if (!isCaptchaVisible()) {
        return 0;
    }
    if (waitCountSoFar >= 2) {
        console.log("多次遇到安全验证/滑块弹窗，已停止自动点击，请手动完成后续操作！");
        return -1;
    }
    console.log("检测到安全验证/滑块弹窗，暂停自动点击，请尽快手动完成验证...");
    var deadline = Date.now() + CAPTCHA_WAIT_TIMEOUT_MS;
    while (Date.now() < deadline) {
        sleep(500);
        if (!isCaptchaVisible()) {
            console.log("验证弹窗已消失，恢复自动执行...");
            return 1;
        }
    }
    console.log("等待手动完成安全验证超时，已停止自动点击，请手动接管！");
    return -1;
}

function startRefreshThread() {
    refreshRunning = true;
    refreshThread = threads.start(function () {
        log("刷新按钮自动点击线程已启动");
        try {
            while (refreshRunning) {
                if (!isExternalPaymentApp()) {
                    var refreshBtn = findExternalNode(textContains("刷新")) || findExternalNode(descContains("刷新"));
                    if (refreshBtn) {
                        clickWidget(refreshBtn);
                        log("点击刷新...");
                        sleep(150);
                        continue;
                    }
                }
                sleep(100);
            }
        } catch (e) {
            // 线程被中断或脚本退出时静默结束
        }
        log("刷新按钮自动点击线程已停止");
    });
}

function stopRefreshThread() {
    refreshRunning = false;
    if (refreshThread) {
        try {
            if (refreshThread.isAlive()) {
                refreshThread.interrupt();
            }
        } catch (e) {
            // ignore
        }
        refreshThread = null;
    }
}

function stopMediaPlayer() {
    if (activeMediaPlayer) {
        try {
            if (activeMediaPlayer.isPlaying()) {
                activeMediaPlayer.stop();
            }
        } catch (e) {
            // ignore
        }
        try {
            activeMediaPlayer.release();
        } catch (e) {
            // ignore
        }
        activeMediaPlayer = null;
    }
}

function cleanupAll() {
    stopRefreshThread();
    stopMediaPlayer();
    try {
        threads.shutDownAll();
    } catch (e) {
        // ignore
    }
}

function ringingBell(durationMs) {
    var playDuration = durationMs || 8000;
    try {
        var uri = android.media.RingtoneManager.getDefaultUri(
            android.media.RingtoneManager.TYPE_RINGTONE
        );
        if (!uri) {
            uri = android.media.RingtoneManager.getDefaultUri(
                android.media.RingtoneManager.TYPE_NOTIFICATION
            );
        }
        var mp = new android.media.MediaPlayer();
        activeMediaPlayer = mp;
        mp.setDataSource(context, uri);
        mp.setLooping(true);
        mp.prepare();
        log("播放锁单响铃提醒...");
        mp.start();
        sleep(playDuration);
    } catch (e) {
        console.warn("响铃提醒播放失败，改用震动提示：" + e);
        try {
            device.vibrate(1000);
        } catch (ve) {
            // ignore
        }
    } finally {
        stopMediaPlayer();
    }
}
