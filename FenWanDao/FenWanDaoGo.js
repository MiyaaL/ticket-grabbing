// 检查无障碍服务是否已经启用，如果没有启用则跳转到无障碍服务启用界面，并等待无障碍服务启动；当无障碍服务启动后脚本会继续运行。
auto.waitFor();
//打开纷玩岛app
app.launchApp("纷玩岛");
openConsole();
console.setTitle("纷玩岛 go!", "#ff11ee00", 30);

// 确认选票自定义坐标（默认为 0，优先通过控件 bounds 点击，未找到时按屏幕比例兜底）
const ConfirmX = 0;
const ConfirmY = 0;
// 兜底点击比例（参考 1080x2400 分辨率下的 878, 2263）
const CONFIRM_FALLBACK_X_RATIO = 878 / 1080;
const CONFIRM_FALLBACK_Y_RATIO = 2263 / 2400;

// 循环等待与点击的最大尝试次数上限，防止遇到验证或售罄时死循环
const OPEN_WAIT_SLEEP_MS = 20;
const MAX_OPEN_WAIT_ATTEMPTS = 1500;
const MAX_CONFIRM_ATTEMPTS = 600;
const MAX_SUBMIT_ATTEMPTS = 300;

//是否在测试调试
var isDebug = false;
//调试模式下的模拟票档自动选择的点击坐标
const debugTicketClickX = 700;
const debugTicketClickY = 990;

main();

//获取输入的抢票时间
function getSellTime() {
    while (true) {
        var sellTime = rawInput("请输入抢票时间(按照默认格式)", "04-21 16:18");
        if (sellTime === null) {
            console.log("已取消输入抢票时间，脚本退出");
            return null;
        }
        var trimmed = sellTime.trim();
        if (trimmed === "" || !/^(\d{4}-)?\d{1,2}-\d{1,2}\s+\d{1,2}:\d{1,2}(:\d{1,2})?$/.test(trimmed)) {
            alert("请输入正确格式的抢票时间，例如 04-21 16:18");
            continue;
        }
        return trimmed;
    }
}

/**
 * 解析抢票时间并处理跨年场景（如 12 月购买次年 1 月场次）
 */
function parseSellTimestamp(inputTime, nowTimestamp) {
    var parts = inputTime.trim().split(/\s+/);
    if (parts.length < 2) {
        return NaN;
    }
    var dateParts = parts[0].split("-");
    var timeParts = parts[1].split(":");
    var year;
    var month;
    var day;
    var explicitYear = false;

    if (dateParts.length === 3) {
        year = parseInt(dateParts[0], 10);
        month = parseInt(dateParts[1], 10) - 1;
        day = parseInt(dateParts[2], 10);
        explicitYear = true;
    } else if (dateParts.length === 2) {
        year = new Date(nowTimestamp).getFullYear();
        month = parseInt(dateParts[0], 10) - 1;
        day = parseInt(dateParts[1], 10);
    } else {
        return NaN;
    }

    if (timeParts.length < 2 || timeParts.length > 3) {
        return NaN;
    }
    var hour = parseInt(timeParts[0], 10);
    var minute = parseInt(timeParts[1], 10);
    var second = timeParts.length === 3 ? parseInt(timeParts[2], 10) : 0;

    if (
        isNaN(year) || isNaN(month) || isNaN(day) ||
        isNaN(hour) || isNaN(minute) || isNaN(second) ||
        month < 0 || month > 11 || day < 1 || day > 31 ||
        hour < 0 || hour > 23 || minute < 0 || minute > 59 || second < 0 || second > 59
    ) {
        return NaN;
    }

    var target = new Date(year, month, day, hour, minute, second, 0).getTime();
    // 未显式指定年份且目标时间远早于当前时间（超过 180 天，如 12 月抢次年 1 月的票），自动顺延至下一年
    var HALF_YEAR_MS = 180 * 24 * 60 * 60 * 1000;
    if (!explicitYear && (nowTimestamp - target) > HALF_YEAR_MS) {
        target = new Date(year + 1, month, day, hour, minute, second, 0).getTime();
    }
    return target;
}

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

function findOpenButton() {
    var labels = ["立即预订", "立即购买", "特惠购票"];
    for (var i = 0; i < labels.length; i++) {
        var label = labels[i];
        var btn =
            classNameStartsWith('android.widget.').desc(label).findOnce() ||
            classNameStartsWith('android.widget.').text(label).findOnce();
        if (btn) {
            return btn;
        }
    }
    return null;
}

function main() {
    console.log("开始抢票!请确保已经预约和预填信息！！！");

    var inputTime = getSellTime();
    if (!inputTime) {
        return;
    }
    //在这里使用输入的时间进行后续操作
    console.log("输入的抢票时间：" + inputTime);

    // 启动时同步服务器时钟偏差，失败自动降级到本机时钟
    var timeOffset = syncServerTimeOffset(3, 0);

    // 设置开抢时间（含跨年处理）
    var parsedTimestamp = parseSellTimestamp(inputTime, Date.now() + timeOffset);
    if (isNaN(parsedTimestamp)) {
        console.error("抢票时间解析失败：" + inputTime);
        return;
    }
    // 减去 45ms 的网络延迟
    var startTimestamp = parsedTimestamp - 45;
    var startTime = convertToTime(startTimestamp);
    console.log("开抢时间：", startTime);
    console.log("等待开抢...");

    // 基于本地时钟偏差动态休眠倒计时，开抢前约 5 秒重新校准一次
    var resynced = (startTimestamp - (Date.now() + timeOffset)) <= 10000;
    while (true) {
        var nowTimestamp = Date.now() + timeOffset;
        var remaining = startTimestamp - nowTimestamp;
        if (remaining <= 0) {
            break;
        }
        if (!resynced && remaining <= 5000) {
            resynced = true;
            timeOffset = syncServerTimeOffset(2, timeOffset);
            continue;
        }
        if (remaining > 60000) {
            sleep(5000);
        } else if (remaining > 10000) {
            sleep(1000);
        } else if (remaining > 2000) {
            sleep(200);
        } else if (remaining > 300) {
            sleep(50);
        } else {
            sleep(10);
        }
    }

    console.log("冲啊！！！");
    var opened = false;
    for (let waitCnt = 1; waitCnt <= MAX_OPEN_WAIT_ATTEMPTS; waitCnt++) {
        var openBtn = findOpenButton();
        if (openBtn) {
            clickWidgetBounds(openBtn);
            opened = true;
            break;
        }
        if (waitCnt % 50 === 0) {
            log("等待开抢按钮次数：" + waitCnt);
        }
        sleep(OPEN_WAIT_SLEEP_MS);
    }
    if (!opened) {
        console.warn("等待开抢按钮达到最大尝试次数（" + MAX_OPEN_WAIT_ATTEMPTS + " 次），请检查页面状态");
        console.log("结束时间：" + convertToTime(Date.now() + timeOffset));
        return;
    }
    console.log("①准备确认购票");

    var confirmSuccess = false;
    // 尝试点击确认，直到出现提交订单按钮或达到最大尝试次数
    for (let cnt = 1; cnt <= MAX_CONFIRM_ATTEMPTS; cnt++) {
        if (isDebug) {
            //调试模式，模拟选择票档，模拟已预约后自动选择票档
            click(debugTicketClickX, debugTicketClickY);
        }

        // 优先通过控件 bounds 点击“确认”，找不到时按屏幕比例坐标兜底，避免盲目双击
        var confirmBtn = text("确认").findOnce() || desc("确认").findOnce();
        if (confirmBtn) {
            clickWidgetBounds(confirmBtn);
        } else {
            var fallbackPoint = getConfirmFallbackPoint();
            click(fallbackPoint.x, fallbackPoint.y);
        }
        sleep(50);
        if (
            className("android.widget.Button").desc("提交订单").exists() ||
            desc("提交订单").exists() ||
            text("提交订单").exists()
        ) {
            confirmSuccess = true;
            break;
        }
        if (cnt % 20 == 0) {
            log("已点击确认次数：" + cnt);
        }
    }
    if (!confirmSuccess) {
        console.warn("确认购票达到最大尝试次数（" + MAX_CONFIRM_ATTEMPTS + " 次），请检查是否遇到验证或已售罄");
        console.log("结束时间：" + convertToTime(Date.now() + timeOffset));
        return;
    }
    console.log("②准备确认支付");

    if (!isDebug) {
        //调试模式时不点击支付按钮
        var orderSuccess = false;
        for (let cnt = 1; cnt <= MAX_SUBMIT_ATTEMPTS; cnt++) {
            var submitBtn =
                className("android.widget.Button").desc("提交订单").findOnce() ||
                desc("提交订单").findOnce() ||
                text("提交订单").findOnce();
            if (submitBtn) {
                clickWidgetBounds(submitBtn);
            }
            var reselectBtn = descContains("重新选择").findOnce() || textContains("重新选择").findOnce();
            if (reselectBtn) {
                clickWidgetBounds(reselectBtn);
            }
            var dialogConfirmBtn =
                className("android.widget.Button").desc("确认").findOnce() ||
                desc("确认").findOnce() ||
                text("确认").findOnce();
            if (dialogConfirmBtn) {
                clickWidgetBounds(dialogConfirmBtn);
            }
            //睡眠，避免过快点击导致卡死
            sleep(200);
            if (descContains("确认并支付").exists() || textContains("确认并支付").exists()) {
                log("抢票成功啦！！！");
                orderSuccess = true;
                break;
            }
            if (cnt % 20 == 0) {
                log("已点击次数：" + cnt);
            }
        }
        if (!orderSuccess) {
            console.warn("提交订单达到最大尝试次数（" + MAX_SUBMIT_ATTEMPTS + " 次），请手动检查页面状态");
        }
    } else {
        console.log("调试模式，不点击支付按钮");
    }

    console.log("结束时间：" + convertToTime(Date.now() + timeOffset));

}

/**
 * 同步服务器与本机时钟偏差（serverTime - localTime），失败时降级返回 fallbackOffset
 */
function syncServerTimeOffset(attempts, fallbackOffset) {
    var defaultOffset = typeof fallbackOffset === "number" ? fallbackOffset : 0;
    var bestOffset = null;
    var bestRtt = Infinity;
    for (var i = 0; i < attempts; i++) {
        var t0 = Date.now();
        var serverTs = getDamaiTimestamp();
        var t1 = Date.now();
        if (serverTs !== null) {
            var rtt = t1 - t0;
            var offset = Math.round(serverTs - (t0 + t1) / 2);
            if (rtt < bestRtt) {
                bestRtt = rtt;
                bestOffset = offset;
            }
        }
        if (i < attempts - 1) {
            sleep(150);
        }
    }
    if (bestOffset !== null) {
        console.log("时钟同步成功，偏差：" + bestOffset + "ms (RTT: " + bestRtt + "ms)");
        return bestOffset;
    }
    console.warn("时钟同步失败，将使用" + (defaultOffset === 0 ? "本机时钟" : "上次同步偏差(" + defaultOffset + "ms)"));
    return defaultOffset;
}

/**
* 
* @returns 大麦服务器时间戳（毫秒数值），获取失败时返回 null
*/
function getDamaiTimestamp() {
    try {
        var res = http.get("https://mtop.damai.cn/gw/mtop.common.getTimestamp/", {
            headers: {
                'Host': 'mtop.damai.cn',
                'Content-Type': 'application/json;charset=utf-8',
                'Accept': '*/*',
                'User-Agent': 'floattime/1.1.1 (iPhone; iOS 15.6; Scale/3.00)',
                'Accept-Language': 'zh-Hans-CN;q=1, en-CN;q=0.9',
                'Accept-Encoding': 'gzip, deflate, br',
                'Connection': 'keep-alive'
            }
        });
        if (!res || res.statusCode !== 200 || !res.body) {
            return null;
        }
        var parsed = JSON.parse(res.body.string());
        if (parsed && parsed.data && parsed.data.t) {
            var serverTs = Number(parsed.data.t);
            if (!isNaN(serverTs) && serverTs > 0) {
                return serverTs;
            }
        }
    } catch (e) {
        console.warn("获取服务器时间失败：" + (e && e.message ? e.message : e));
    }
    return null;
}

/**
* 
* @param {时间戳} timestamp 
* @returns ISO 8601 格式的北京时间（UTC+8）
*/
function convertToTime(timestamp) {
    var ts = Number(timestamp);
    if (isNaN(ts)) {
        return "";
    }
    var beijingDate = new Date(ts + 8 * 60 * 60 * 1000);
    var year = beijingDate.getUTCFullYear();
    var month = (beijingDate.getUTCMonth() + 1).toString().padStart(2, "0");
    var day = beijingDate.getUTCDate().toString().padStart(2, "0");
    var hours = beijingDate.getUTCHours().toString().padStart(2, "0");
    var minutes = beijingDate.getUTCMinutes().toString().padStart(2, "0");
    var seconds = beijingDate.getUTCSeconds().toString().padStart(2, "0");
    var milliseconds = beijingDate.getUTCMilliseconds().toString().padStart(3, "0");
    var iso8601 = `${year}-${month}-${day} ${hours}:${minutes}:${seconds}.${milliseconds}`;
    return iso8601;
}