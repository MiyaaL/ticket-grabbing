// 检查无障碍服务是否已经启用，如果没有启用则跳转到无障碍服务启用界面，并等待无障碍服务启动；当无障碍服务启动后脚本会继续运行。
auto.waitFor();
//打开猫眼app
app.launchApp("票星球");
openConsole();
console.setTitle("票星球 go!", "#ff11ee00", 30);

// 确认选票自定义坐标（默认为 0，优先通过控件 bounds 点击，未找到时按屏幕比例兜底）
const ConfirmX = 0;
const ConfirmY = 0;
// 兜底点击比例（参考 1080x2400 分辨率下的 878, 2263）
const CONFIRM_FALLBACK_X_RATIO = 878 / 1080;
const CONFIRM_FALLBACK_Y_RATIO = 2263 / 2400;

// 轮询与点击间隔（毫秒）及最大尝试次数上限
const OPEN_WAIT_SLEEP_MS = 20;
const CLICK_INTERVAL_MS = 70;
const MAX_OPEN_WAIT_ATTEMPTS = 15000;
const MAX_CONFIRM_ATTEMPTS = 400;
const MAX_PAY_ATTEMPTS = 200;

//是否在测试调试
var isDebug = false;
//调试模式下的模拟票档自动选择的点击坐标
const debugTicketClickX = 310;
const debugTicketClickY = 880;

main();

/**
 * 优先按控件 bounds 中心点击，bounds 不可用时退回 widget.click()
 */
function clickWidgetBounds(widget) {
    if (!widget) {
        return false;
    }
    var b = widget.bounds();
    if (b && b.width() > 0 && b.height() > 0 && b.centerX() >= 0 && b.centerY() >= 0) {
        var w = device.width || 0;
        var h = device.height || 0;
        if ((w === 0 || b.centerX() <= w) && (h === 0 || b.centerY() <= h)) {
            return click(b.centerX(), b.centerY());
        }
    }
    return widget.click();
}

function getConfirmFallbackPoint() {
    if (ConfirmX > 0 && ConfirmY > 0) {
        return { x: ConfirmX, y: ConfirmY };
    }
    var w = device.width || 1080;
    var h = device.height || 2400;
    return {
        x: Math.round(w * CONFIRM_FALLBACK_X_RATIO),
        y: Math.round(h * CONFIRM_FALLBACK_Y_RATIO)
    };
}

function findButtonByLabel(label) {
    return desc(label).findOnce() || text(label).findOnce();
}

function findOpenButton() {
    var labels = ["立即预订", "立即购票", "特惠购票", "立即购买"];
    for (var i = 0; i < labels.length; i++) {
        var btn = findButtonByLabel(labels[i]);
        if (btn) {
            return btn;
        }
    }
    return null;
}

function findPayButton() {
    return (
        className("android.widget.Button").desc("去支付").findOnce() ||
        className("android.widget.Button").text("去支付").findOnce() ||
        desc("去支付").findOnce() ||
        text("去支付").findOnce()
    );
}

function main() {
    console.log("开始票星球抢票!");

    console.log("等待开抢，请务必完成抢票准备...");
    var opened = false;
    for (let waitCnt = 1; waitCnt <= MAX_OPEN_WAIT_ATTEMPTS; waitCnt++) {
        var openBtn = findOpenButton();
        if (openBtn) {
            clickWidgetBounds(openBtn);
            opened = true;
            break;
        }
        sleep(OPEN_WAIT_SLEEP_MS);
    }
    if (!opened) {
        console.warn("等待开抢按钮达到最大尝试次数（" + MAX_OPEN_WAIT_ATTEMPTS + " 次），脚本结束");
        return;
    }
    console.log("①准备确认购票");

    var confirmSuccess = false;
    // 尝试点击下一步，直到出现去支付按钮或达到最大尝试次数
    for (let cnt = 1; cnt <= MAX_CONFIRM_ATTEMPTS; cnt++) {
        if (isDebug) {
            //调试模式，模拟选择票档，模拟已预约后自动选择票档
            click(debugTicketClickX, debugTicketClickY);
        }

        // 优先通过控件 bounds 点击“下一步”，找不到时按屏幕比例坐标兜底，避免盲目双击
        var nextBtn = findButtonByLabel("下一步");
        if (nextBtn) {
            clickWidgetBounds(nextBtn);
        } else {
            var fallbackPoint = getConfirmFallbackPoint();
            click(fallbackPoint.x, fallbackPoint.y);
        }
        sleep(CLICK_INTERVAL_MS);
        if (findPayButton()) {
            confirmSuccess = true;
            break;
        }
        if (cnt % 20 == 0) {
            log("已点击确认次数：" + cnt);
        }
    }
    if (!confirmSuccess) {
        console.warn("确认购票达到最大尝试次数（" + MAX_CONFIRM_ATTEMPTS + " 次），请检查是否遇到验证或已售罄");
        return;
    }
    console.log("②准备确认支付");

    if (!isDebug) {
        //调试模式时不点击支付按钮
        var payCompleted = false;
        for (let cnt = 1; cnt <= MAX_PAY_ATTEMPTS; cnt++) {
            var payBtn = findPayButton();
            if (!payBtn) {
                payCompleted = true;
                break;
            }
            clickWidgetBounds(payBtn);
            sleep(CLICK_INTERVAL_MS);
            if (cnt % 20 == 0) {
                log("已点击支付次数：" + cnt);
            }
        }
        if (!payCompleted && findPayButton()) {
            console.warn("点击去支付达到最大尝试次数（" + MAX_PAY_ATTEMPTS + " 次），请手动检查页面状态");
        }
    } else {
        console.log("调试模式，不点击支付按钮");
    }

    console.log("结束");

}
