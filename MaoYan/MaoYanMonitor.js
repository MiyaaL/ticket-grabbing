// 检查无障碍服务是否已经启用，如果没有启用则跳转到无障碍服务启用界面，并等待无障碍服务启动；当无障碍服务启动后脚本会继续运行。
auto.waitFor();
//打开猫眼app
app.launchApp("猫眼");

openConsole();
console.setTitle("余票监控 go!", "#ff11ee00", 30);

//监控刷新票档时间间隔，单位：秒
const monitorIntervalSeconds = 2;
//支付按钮最大尝试点击次数，避免售罄或异常页面死循环
const maxPayClickAttempts = 120;

//WebHook地址，用于抢到了之后推送消息
const webHookNoticeUrl = "";
//是否响铃提醒
const isRingingBell = true;

//是否在测试调试，测试时不会点击支付按钮，避免生成过多订单
var isDebug = false;

//默认参数收集，如果设置了默认值，可以直接使用默认值，不再需要弹窗输入，加快脚本启动进程
//默认场次信息，例如：05-18,05-19
var defaultPlayEtcStr = "";
//默认最高票价，例如：800
var defaultMaxTicketPrice = "";
//默认观演人，例如：观演人a,观演人b
var defaultViewers = "";

//并发控制标志：提交订单期间暂停主线程切场次，脚本退出时通知后台线程停止
var isSubmitting = false;
var isRunning = true;

//支付/提交按钮正则（兼容多行文案）与非支付按钮排除正则
const PAY_BUTTON_REGEX = "[\\s\\S]*(立即支付|提交订单|去支付|确认支付|立即付款)[\\s\\S]*";
const NON_PAY_BUTTON_RE = /返回|取消|关闭|知道了|刷新|去看看|确定|确认/;
//售罄或下单失败提示关键字
const SOLD_OUT_KEYWORDS = [
    "已售罄", "票已经卖完了", "库存不足", "余票不足",
    "已抢光", "手慢了", "暂无余票", "已售完", "返回重选", "返回上一页"
];

main();


//获取输入票价信息
function getMaxTicketPrice() {
    var ticketPrice = rawInput("请输入监控最高票价", "800");
    if (ticketPrice == null || ticketPrice.trim() == '' || isNaN(Number(ticketPrice.trim())) || Number(ticketPrice.trim()) <= 0) {
        alert("请输入有效的监控最高票价!");
        return getMaxTicketPrice();
    }
    return Number(ticketPrice.trim());
}

//获取输入的场次信息
function getPlayEtc() {
    var playEtc = rawInput("请输入场次关键字(按照默认格式)", "05-18,05-19");
    if (playEtc == null || playEtc.trim() == '') {
        alert("请输入场次信息!");
        return getPlayEtc();
    }
    return playEtc.trim();
}

//获取输入的观演人姓名
function getViewers() {
    var viewers = rawInput("请输入观演人姓名(多个以英文逗号分隔)", "默认人");
    if (viewers == null || viewers.trim() == '') {
        alert("请输入观演人姓名!");
        return getViewers();
    }
    return viewers.trim();
}

function splitNonEmpty(str) {
    return String(str).split(',').map(function (s) {
        return s.trim();
    }).filter(function (s) {
        return s.length > 0;
    });
}

/**
 * 安全点击控件：优先 widget.click()，失败后回退到 bounds() 中心点击
 * 不使用任何硬编码 1080p 坐标，兼容 vivo X200 Pro (1260x2800 / OriginOS 5) 等设备
 */
function clickWidgetSafe(widget) {
    if (!widget) {
        return false;
    }
    try {
        if (widget.click()) {
            return true;
        }
    } catch (e) {
        // 控件可能失效，尝试坐标兜底
    }
    try {
        var rect = widget.bounds();
        if (rect && rect.width() > 0 && rect.height() > 0) {
            var cx = rect.centerX();
            var cy = rect.centerY();
            var hasScreen = device.width > 0 && device.height > 0;
            if (!hasScreen || (cx >= 0 && cx <= device.width && cy >= 0 && cy <= device.height)) {
                return click(cx, cy);
            }
        }
    } catch (e) {
        if (isDebug) {
            console.error("bounds 中心点击失败：" + e);
        }
    }
    return false;
}

/**
 * 可中断等待：提交订单中或脚本退出时提前唤醒，避免并发切换场次
 */
function sleepWithCancel(totalMs) {
    var elapsed = 0;
    while (elapsed < totalMs && isRunning && !isSubmitting) {
        var remain = totalMs - elapsed;
        sleep(remain < 200 ? remain : 200);
        elapsed += 200;
    }
}

/**
 * 检测是否出现售罄或下单失败提示，避免在支付循环中死循环
 */
function detectSoldOutOrFailure() {
    for (var i = 0; i < SOLD_OUT_KEYWORDS.length; i++) {
        var kw = SOLD_OUT_KEYWORDS[i];
        if (textContains(kw).exists() || descContains(kw).exists()) {
            return kw;
        }
    }
    // 仅检测弹窗/页面主体中的“返回”文本按钮，排除顶部导航栏（上方 20% 区域）
    var backBtns = text("返回").find();
    var screenH = device.height > 0 ? device.height : 0;
    for (var j = 0; j < backBtns.length; j++) {
        var rect = backBtns[j] ? backBtns[j].bounds() : null;
        if (rect && rect.width() > 0 && rect.height() > 0 && (screenH <= 0 || rect.centerY() > screenH * 0.2)) {
            return "返回";
        }
    }
    return null;
}

function findShortPayNodeInLowerHalf(nodes, useDesc, screenH) {
    for (var i = 0; i < nodes.length; i++) {
        var node = nodes[i];
        if (!node) {
            continue;
        }
        var label = useDesc ? node.desc() : node.text();
        var rect = node.bounds();
        if (label != null && String(label).trim().length <= 20
            && rect && rect.width() > 0 && rect.height() > 0
            && (screenH <= 0 || rect.centerY() >= screenH * 0.5)) {
            return node;
        }
    }
    return null;
}

/**
 * 精确查找支付/提交订单按钮，避免误匹配普通 android.widget.Button
 */
function findPayButton() {
    // 1. 优先匹配显式支付文案的 Button
    var btn = className("android.widget.Button").textMatches(PAY_BUTTON_REGEX).findOnce()
        || className("android.widget.Button").descMatches(PAY_BUTTON_REGEX).findOnce();
    if (btn) {
        return btn;
    }
    // 2. 兼容非 Button 控件（如 TextView / WebView 节点）承载支付文案，限定短文案且位于屏幕下半区
    var screenH = device.height > 0 ? device.height : 0;
    btn = findShortPayNodeInLowerHalf(textMatches(PAY_BUTTON_REGEX).find(), false, screenH)
        || findShortPayNodeInLowerHalf(descMatches(PAY_BUTTON_REGEX).find(), true, screenH);
    if (btn) {
        return btn;
    }
    // 3. 安全兜底：确认处于订单确认页且未售罄时，匹配屏幕下方非取消/返回类 Button
    var onOrderPage = textContains("观演人").exists() || descContains("观演人").exists()
        || textContains("实名").exists() || textContains("合计").exists();
    if (!onOrderPage || detectSoldOutOrFailure()) {
        return null;
    }
    var buttons = className("android.widget.Button").find();
    for (var i = 0; i < buttons.length; i++) {
        var candidate = buttons[i];
        if (!candidate) {
            continue;
        }
        var cText = candidate.text() != null ? String(candidate.text()).trim() : "";
        var cDesc = candidate.desc() != null ? String(candidate.desc()).trim() : "";
        if ((cText && NON_PAY_BUTTON_RE.test(cText)) || (cDesc && NON_PAY_BUTTON_RE.test(cDesc))) {
            continue;
        }
        var rect = candidate.bounds();
        if (rect && rect.width() > 0 && rect.height() > 0 && (screenH <= 0 || rect.centerY() >= screenH * 0.6)) {
            return candidate;
        }
    }
    return null;
}

function waitForPayButton(timeoutMs) {
    var deadline = Date.now() + timeoutMs;
    while (isRunning && Date.now() < deadline) {
        var payBtn = findPayButton();
        if (payBtn) {
            return payBtn;
        }
        if (!text("确认").exists() && !textContains("¥").exists() && detectSoldOutOrFailure()) {
            return null;
        }
        sleep(50);
    }
    return findPayButton();
}

function getCurrentPackageSafe() {
    try {
        return currentPackage();
    } catch (e) {
        return "";
    }
}

function isExternalPayApp(initialPkg) {
    var pkg = getCurrentPackageSafe();
    return Boolean(pkg && pkg !== initialPkg && (pkg === "com.tencent.mm" || pkg === "com.eg.android.AlipayGphone"));
}

function isTicketNodeAvailable(btn) {
    if (!btn) {
        return false;
    }
    var parent = btn.parent();
    if (parent) {
        return descOrTextNotContains(parent, "缺货");
    }
    var btnText = btn.text();
    var btnDesc = btn.desc();
    return (btnText == null || !String(btnText).includes("缺货"))
        && (btnDesc == null || !String(btnDesc).includes("缺货"));
}

function main() {
    events.on("exit", function () {
        isRunning = false;
        isSubmitting = false;
        threads.shutDownAll();
    });

    var playEtcStr = defaultPlayEtcStr ? defaultPlayEtcStr : getPlayEtc();
    let playEtcArr = splitNonEmpty(playEtcStr);
    console.log("监控购票场次：" + playEtcArr);
    var hasDefaultPrice = defaultMaxTicketPrice !== undefined
        && defaultMaxTicketPrice !== null
        && String(defaultMaxTicketPrice).trim() !== '';
    var maxTicketPrice = hasDefaultPrice ? Number(String(defaultMaxTicketPrice).trim()) : getMaxTicketPrice();
    if (isNaN(maxTicketPrice) || maxTicketPrice <= 0) {
        console.error("默认最高票价无效，请重新输入：" + defaultMaxTicketPrice);
        maxTicketPrice = getMaxTicketPrice();
    }
    console.log("监控最高票价：" + maxTicketPrice);
    var viewers = defaultViewers ? defaultViewers : getViewers();
    console.log("观演人：" + viewers);

    //等待一小会儿，避免上个弹窗还没关闭，无法正确判断票档区布局元素是否存在
    sleep(50);
    if (!textContains("¥").exists()) {
        refresh_ticket_dom();
    }
    if (!textContains("¥").exists()) {
        console.log('请主动点击中间票档区域任意按钮刷新dom');
    }
    console.log('进入监控');

    //出现刷新按钮时点击刷新
    threads.start(function () {
        log('刷新按钮自动点击线程已启动');
        while (isRunning) {
            if (isSubmitting) {
                sleep(200);
                continue;
            }
            var refreshBtn = textContains("刷新").findOne(1000);
            if (refreshBtn && isRunning && !isSubmitting) {
                clickWidgetSafe(refreshBtn);
                log("点击刷新...");
                //避免点击过快
                sleep(150);
            }
        }
    });

    threads.start(function () {
        console.log("开启票档扫描线程");
        while (isRunning) {
            //当前还在票档界面且未在提交订单，就持续扫描
            while (isRunning && !isSubmitting && textContains("¥").exists()) {
                cycleMonitor(maxTicketPrice, viewers);
                //50ms扫描一次
                sleep(50);
            }
            sleep(500);
        }
    });

    sleep(1000);
    while (isRunning) {
        if (isSubmitting) {
            sleep(200);
            continue;
        }
        //只要当前在场次选择界面且未在提交订单，就点击刷新余票信息
        if (className("android.widget.TextView").text("场次").exists() && !textContains("数量").exists()) {
            for (let playEtc of playEtcArr) {
                if (!isRunning || isSubmitting) {
                    break;
                }
                if (!className("android.widget.TextView").text("场次").exists() || textContains("数量").exists()) {
                    break;
                }
                if (isDebug) {
                    log("刷新场次余票信息：" + playEtc);
                }
                //刷新余票信息
                var sessionWidget = textContains(playEtc).findOne(1500);
                if (sessionWidget && isRunning && !isSubmitting) {
                    clickWidgetSafe(sessionWidget);
                }
                //点击一个场次，间隔时间后继续点击下一个场次（提交中立即中断等待）
                sleepWithCancel(monitorIntervalSeconds * 1000);
            }
        } else {
            sleep(200);
        }
    }
}

function cycleMonitor(maxTicketPrice, viewers) {
    if (!isRunning || isSubmitting) {
        return;
    }
    //获取符合条件的票档数组
    let targetTickets = get_less_than_tickets(maxTicketPrice);
    for (let amount of targetTickets) {
        if (!isRunning || isSubmitting) {
            break;
        }
        log("开冲一个：" + amount);
        if (doSubmit(amount, viewers)) {
            break;
        }
    }
}

function findAvailableTicketWidget(amount) {
    var priceBtns = textContains("¥" + amount).find();
    var exactPriceRe = new RegExp("¥" + amount + "(?:[^0-9]|$)");
    for (var i = 0; i < priceBtns.length; i++) {
        var btn = priceBtns[i];
        var btnText = btn ? btn.text() : null;
        if (btnText && exactPriceRe.test(String(btnText)) && isTicketNodeAvailable(btn)) {
            return btn;
        }
    }
    return null;
}

function doSubmit(amount, viewers) {
    if (isSubmitting) {
        return false;
    }
    isSubmitting = true;
    try {
        let viewersArr = splitNonEmpty(viewers);
        if (viewersArr.length === 0) {
            console.log("观演人列表为空，跳过提交");
            return false;
        }

        var ticketWidget = findAvailableTicketWidget(amount);
        if (!ticketWidget) {
            if (isDebug) {
                console.log("票档已无可用余票：¥" + amount);
            }
            return false;
        }
        clickWidgetSafe(ticketWidget);
        if (!textContains("数量").findOne(3000)) {
            console.log("未弹出数量选择区，继续刷新");
            return false;
        }

        var countWidget = textMatches("\\d+份").findOne(2000);
        if (countWidget) {
            var curCount = parseInt(String(countWidget.text()).replace("份", ""), 10);
            if (isNaN(curCount)) {
                curCount = 1;
            }
            //根据观演人数点+1
            let plusObj = null;
            for (let i = curCount; i < viewersArr.length; i++) {
                if (!plusObj) {
                    var ticketNumWidget = textMatches("\\d+份").findOne(2000);
                    var ticketNumParent = ticketNumWidget ? ticketNumWidget.parent() : null;
                    if (ticketNumParent && ticketNumParent.childCount() > 0) {
                        var numChildren = ticketNumParent.children();
                        if (numChildren && numChildren.length > 0) {
                            plusObj = numChildren[numChildren.length - 1];
                        }
                    }
                }
                if (!plusObj) {
                    console.log("未找到增加数量按钮，放弃本次提交");
                    return false;
                }
                clickWidgetSafe(plusObj);
                sleep(50);
            }
        }
        //plus点击后，等待数量组件框刷新，很重要
        if (!textMatches("\\d+份").findOne(2000)) {
            console.log("数量组件刷新超时，继续刷新");
            return false;
        }
        if (!text(viewersArr.length + "份").exists()) {
            console.log("票数不足，继续刷新");
            return false;
        }

        let attemptCnt = 0;
        let attemptMaxCnt = 150;
        while (isRunning && (text("确认").exists() || desc("确认").exists()) && attemptCnt < attemptMaxCnt) {
            if (textContains("票已经卖完了").exists() || textContains("库存不足").exists() || textContains("余票不足").exists()) {
                console.log("确认时检测到售罄提示，继续刷新");
                return false;
            }
            if (findPayButton()) {
                if (isDebug) {
                    console.log("找到支付按钮，准备支付");
                }
                break;
            }
            var confirmBtn = text("确认").findOnce() || desc("确认").findOnce();
            if (confirmBtn) {
                clickWidgetSafe(confirmBtn);
                if (isDebug) {
                    console.log("点击确认");
                }
            }
            attemptCnt++;
            sleep(50);
        }
        if (attemptCnt >= attemptMaxCnt && !findPayButton()) {
            if (isDebug) {
                console.log("尝试次数过多，继续刷新");
            }
            return false;
        }
        log("尝试次数：" + attemptCnt);

        //等待支付按钮出现（带超时保护，避免卡死）
        var payBtn = waitForPayButton(5000);
        if (!payBtn) {
            console.log("未进入支付确认页，继续刷新");
            return false;
        }
        //选择对应的观演人
        if (viewersArr.length !== 1 || viewersArr[0] !== "默认人") {
            uncheckIfDefaultUserNotInViewer(viewersArr);
            for (let i = 0; i < viewersArr.length; i++) {
                let viewer = viewersArr[i];
                let viewerObj = className("android.widget.TextView").text(viewer).findOne(2000) || text(viewer).findOne(1000);
                if (viewerObj) {
                    checkViewer(viewerObj);
                } else {
                    console.warn("未找到观演人：" + viewer);
                }
            }
        }

        if (isDebug) {
            console.log("调试模式：已定位支付页，跳过点击支付按钮");
            return true;
        }

        var reachedExternalPay = false;
        console.log("准备点击支付按钮");
        var initialPkg = getCurrentPackageSafe();
        var soldOutReason = null;
        var payClickCnt = 0;
        while (isRunning && payClickCnt < maxPayClickAttempts) {
            if (isExternalPayApp(initialPkg)) {
                reachedExternalPay = true;
                break;
            }
            soldOutReason = detectSoldOutOrFailure();
            if (soldOutReason) {
                log("检测到售罄/失败提示[" + soldOutReason + "]，退出支付重试");
                break;
            }
            var currentPayBtn = findPayButton();
            if (!currentPayBtn) {
                break;
            }
            clickWidgetSafe(currentPayBtn);
            sleep(50);
            if (payClickCnt % 20 == 0) {
                log("点支付次数:" + payClickCnt + " 可继续等待或返回上一个界面继续刷新其他票档");
            }
            payClickCnt++;
        }
        if (soldOutReason) {
            return false;
        }
        if (payClickCnt >= maxPayClickAttempts && findPayButton()) {
            log("达到最大支付点击次数(" + maxPayClickAttempts + ")，停止重试并继续刷新");
            return false;
        }

        console.log("结束，等待5秒后触发判断是否抢到");
        sleep(5000);
        if (reachedExternalPay
            || textContains("微信支付").exists()
            || descContains("微信支付").exists()
            || textContains("支付宝").exists()
            || descContains("支付宝").exists()) {
            log("抢到啦！！！请尽快支付！！！");
            //webHook推送
            if (webHookNoticeUrl.length > 0) {
                webHookSend("抢到啦！！！请尽快支付！！！");
            }
            //播放提示音
            if (isRingingBell) {
                ringingBell(0);
            }
        }
        return true;
    } catch (e) {
        console.error("提交订单过程发生异常：" + e);
        return false;
    } finally {
        isSubmitting = false;
    }
}


/**
 * 当默认人不在观演人列表中时，取消默认人的选中状态
 */
function uncheckIfDefaultUserNotInViewer(viewersArr) {
    var defaultTag = text("默认").findOne(1500);
    if (!defaultTag) {
        if (isDebug) {
            console.log("未找到默认观演人标识，跳过取消默认勾选");
        }
        return;
    }
    var parent = defaultTag.parent();
    if (!parent) {
        return;
    }
    var children = parent.children();
    if (!children || children.length === 0 || !children[0]) {
        return;
    }
    var defaultUserObj = children[0];
    var defaultUser = defaultUserObj.text();
    if (defaultUser != null && !viewersArr.includes(String(defaultUser).trim())) {
        uncheckViewer(defaultUserObj);
    }
}

function checkViewer(viewerObj) {
    clickViewerCheckBox(viewerObj, true);
}

function uncheckViewer(viewerObj) {
    clickViewerCheckBox(viewerObj, false);
}

/**
 * 点击观演人勾选框
 * @param {viewerObj} 观演人姓名text所在的对象 
 * @param {*} isChecked 当前目标操作是否为选中
 */
function clickViewerCheckBox(viewerObj, isChecked) {
    if (!viewerObj) {
        return;
    }
    var p1 = viewerObj.parent();
    var p2 = p1 ? p1.parent() : null;
    if (!p2) {
        return;
    }
    var children = p2.children();
    if (!children) {
        return;
    }
    var handled = false;
    children.forEach(function (child) {
        if (!child || handled) {
            return;
        }
        // console.log(child.className()+" "+child.text());
        if (child.className() == "android.widget.Image") {
            var childText = child.text();
            //当前目标操作为选中 且 当前状态为未选中
            if (childText == "wc0GRRGh2f2pQAAAABJRU5ErkJggg==") {
                if (isChecked) {
                    console.log("选中观演人：" + viewerObj.text());
                    clickWidgetSafe(child);
                }
                handled = true;
            }
            //当前目标操作为取消选中 且 当前状态为选中
            if (childText == "B85bZ04Z1b5tAAAAAElFTkSuQmCC") {
                if (!isChecked) {
                    console.log("取消选中观演人：" + viewerObj.text());
                    clickWidgetSafe(child);
                }
                handled = true;
            }
        }
    });
    // 兼容原生 CheckBox / checkable 控件改版
    if (!handled) {
        children.forEach(function (child) {
            if (!child || handled) {
                return;
            }
            if (child.className() == "android.widget.CheckBox"
                || (typeof child.checkable === "function" && child.checkable())) {
                var currentlyChecked = typeof child.checked === "function" && child.checked();
                if (isChecked && !currentlyChecked) {
                    console.log("选中观演人：" + viewerObj.text());
                    clickWidgetSafe(child);
                    handled = true;
                } else if (!isChecked && currentlyChecked) {
                    console.log("取消选中观演人：" + viewerObj.text());
                    clickWidgetSafe(child);
                    handled = true;
                }
            }
        });
    }
}


/**
* 
* @returns 大麦服务器时间戳（异常时回退本地时间戳）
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
        if (res && res.statusCode == 200 && res.body) {
            var parsed = JSON.parse(res.body.string());
            if (parsed && parsed.data && parsed.data.t != null) {
                var ts = Number(parsed.data.t);
                if (!isNaN(ts)) {
                    return ts;
                }
            }
        }
        console.warn("获取大麦服务器时间戳响应异常，回退使用本地时间");
    } catch (e) {
        console.error("获取大麦服务器时间戳失败，回退使用本地时间：" + e);
    }
    return Date.now();
}

/**
* 
* @param {时间戳} timestamp 
* @returns ISO 8601 格式的北京时间 (UTC+8)
*/
function convertToTime(timestamp) {
    var ts = Number(timestamp);
    if (isNaN(ts)) {
        return "";
    }
    var date = new Date(ts + 8 * 3600 * 1000);
    var year = date.getUTCFullYear();
    var month = (date.getUTCMonth() + 1).toString().padStart(2, "0");
    var day = date.getUTCDate().toString().padStart(2, "0");
    var hours = date.getUTCHours().toString().padStart(2, "0");
    var minutes = date.getUTCMinutes().toString().padStart(2, "0");
    var seconds = date.getUTCSeconds().toString().padStart(2, "0");
    var milliseconds = date.getUTCMilliseconds().toString().padStart(3, "0");
    var iso8601 = `${year}-${month}-${day} ${hours}:${minutes}:${seconds}.${milliseconds}`;
    return iso8601;
}

/**
 * alert一个弹窗，提前使用异步线程延时点击关闭alert弹窗
 */
function refresh_ticket_dom() {
    threads.start(function () {
        var okBtn = id("md_buttonDefaultPositive").findOne(3000) || text("确定").findOne(1000);
        if (okBtn) {
            clickWidgetSafe(okBtn);
        }
    });
    alert("刷新dom!");
}

function get_less_than_tickets(maxTicketPrice) {
    var maxPrice = Number(maxTicketPrice);
    var targetTickets = [];
    if (isNaN(maxPrice) || maxPrice <= 0) {
        return targetTickets;
    }
    textContains("¥").find().forEach(function (btn) {
        var btnText = btn ? btn.text() : null;
        //适配：某些设备上，缺货提示在文本中；某些设备上，缺货提示在兄弟元素中
        if (btnText && isTicketNodeAvailable(btn)) {
            let match = String(btnText).match(/¥(\d+)/);
            let amount;
            if (match && (amount = parseInt(match[1], 10)) <= maxPrice) {
                if (targetTickets.indexOf(amount) === -1) {
                    targetTickets.push(amount);
                }
            }
        }
    });
    targetTickets.sort(function (a, b) {
        return a - b;
    });

    if (isDebug) {
        log("符合条件:" + targetTickets);
    }
    return targetTickets;
}

/**
 * 查看node节点及其所有子节点是否不包含str
 * @param {*} node 
 * @param {*} str 
 * @returns {boolean} 不包含返回 true，包含返回 false
 */
function descOrTextNotContains(node, str) {
    if (!node) {
        return true;
    }
    var nodeText = node.text();
    var nodeDesc = node.desc();
    if ((nodeText != null && String(nodeText).includes(str))
        || (nodeDesc != null && String(nodeDesc).includes(str))) {
        return false;
    }
    var count = node.childCount();
    if (count > 0) {
        var children = node.children();
        if (children) {
            var len = typeof children.length === 'number' ? children.length : count;
            for (let i = 0; i < len; i++) {
                var child = children[i];
                if (child && !descOrTextNotContains(child, str)) {
                    return false;
                }
            }
        }
    }
    return true;
}


function webHookSend(content) {
    try {
        let res = http.postJson(webHookNoticeUrl, {
            "msg_type": "text",
            "content": {
                "text": content
            }
        }, {
            headers: {
                "Content-Type": "application/json",
                "Accept": "application/json"
            }
        });
        console.log("webHook通知结果：" + (res && res.body ? res.body.string() : "无响应"));
    } catch (e) {
        console.error("webHook推送失败：" + e);
    }
}

function ringingBell(铃声类型, 是否循环播放, 播放时长) {
    var 播放时长 = 播放时长 || 10000;
    var 是否循环播放 = 是否循环播放 || false;
    if (是否循环播放) {
        播放时长 = 666 * 1000;
    }
    var 铃声选择结果 = android.media.RingtoneManager.TYPE_NOTIFICATION;
    switch (铃声类型) {
        case 0:
            铃声选择结果 = android.media.RingtoneManager.TYPE_RINGTONE;
            break;
        case 1:
            铃声选择结果 = android.media.RingtoneManager.TYPE_ALARM;
            break;
        case 2:
            铃声选择结果 = android.media.RingtoneManager.TYPE_ALL;
            break;
        default:
            break;
    }
    var mp = new android.media.MediaPlayer();
    mp.setDataSource(context, android.media.RingtoneManager.getDefaultUri(铃声选择结果));
    if (是否循环播放) mp.setLooping(true);
    mp.prepare();
    log("播放铃声...")
    mp.start();
    threads.start(function () {
        sleep(播放时长);
        if (mp.isPlaying()) {
            mp.stop();
        }
    });

    events.on("exit", function () {
        if (mp.isPlaying()) {
            mp.stop();
        }
    });
    return mp;
}
