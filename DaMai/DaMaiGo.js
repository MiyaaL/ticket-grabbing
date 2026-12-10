/**
 * 大麦首发预选卡点抢票脚本（已适配 vivo X200 Pro：1260×2800，Android 15 / OriginOS 5）
 *
 * 运行环境：AutoX.js v6.5.8（Mozilla Rhino 引擎）
 * 适用场景：大麦 App（cn.damai）首发卡点抢票（配合大麦官方「抢票攻略」提前预选场次、票档与观演人）
 *
 * vivo X200 Pro（Android 15 / OriginOS 5）使用前必读：
 * 1. 解除受限制的设置：桌面长按 AutoX.js -> 应用信息 -> 右上角「更多」-> 允许受限制的设置；
 * 2. 开启无障碍与悬浮窗：设置 -> 快捷与辅助 -> 无障碍 -> 开启 AutoX.js 无障碍服务，并授予悬浮窗及后台弹出界面权限；
 * 3. 悬浮窗停靠左上角：启动后将 AutoX.js 悬浮控制台缩小并停靠在【屏幕左上角】，切勿遮挡大麦底部按钮区域（Android 15 可能拦截被悬浮窗遮挡的点击）；
 * 4. 后台保活白名单：电池 -> 后台耗电管理 -> 将 AutoX.js 设为「允许后台高耗电」，并在多任务界面加锁防杀；
 * 5. 提前完成大麦「抢票攻略」预选：开抢前务必在大麦 App 内完成实名认证、默认地址，并通过「抢票攻略 / 预约抢票」提前预选场次、票档与实名观演人；
 * 6. 【强烈建议先演练】首次使用务必先将下方 isDebug 改为 true，找一个当前在售演出测试完整流程
 *    （演练模式会输出页面可见按钮/底部控件诊断摘要，且绝不点击最终提交/支付按钮），确认无误后再改回 isDebug = false 正式抢票！
 *
 * 合规与实机兼容性说明：
 * - 本脚本仅基于系统无障碍服务模拟人工点击，不进行任何滑块/拼图/人机验证自动绕过，亦不绕过应用内反自动化触摸防护。
 * - 实机验证记录（vivo X200 Pro / Android 16 / OriginOS 6 + 大麦 v9.0.40）：
 *   1) 大麦 v9.0.40 已在详情页底部主按钮使用 SafeTouchLinearLayout + SafeTextView、在 SKU 确认按钮使用 DMSafeLabelView，
 *      会隐藏无障碍文字并主动拒收 Android 无障碍服务注入的点击与手势事件；
 *   2) 确认购买页（DmOrderActivity）的「立即提交」与实名观演人 CheckBox 仍为原生无障碍控件，可正常识别与辅助；
 *   3) 因此在大麦 v9.0.40 上本脚本适用于 MTOP 校时精准倒计时 + 进入确认购买页后的观演人/提交辅助，详情页开抢与 SKU 确认需人工手指点击。
 * - 检测到安全验证或选座页面时立即暂停自动点击并提醒人工接管；进入收银台/支付宝/微信后立即停手并响铃通知。
 */

// 检查无障碍服务是否已启用，未启用时跳转系统无障碍设置并等待开启
auto.waitFor();
openConsole();
console.setTitle("大麦 go!", "#ff11ee00", 30);

// ==================== 用户配置区 ====================

// 启动时是否自动拉起大麦 App：
// false（默认，推荐）= 避免 app.launchApp("大麦") 触发开屏广告把已打开的演出详情页重置回首页；运行后请通过多任务切回大麦详情页
const autoLaunchApp = false;

// 【重要】首次使用请先设为 true，在当前在售演出中测试演练！
// true  = 演练诊断模式：打印页面可见动作/底部控件诊断摘要，到达订单提交页立即安全停止，绝不点击最终提交/支付按钮
// false = 正式卡点抢票模式
var isDebug = false;

// 默认开抢时间（北京时间 UTC+8）：
// 支持格式："MM-DD HH:mm"、"MM-DD HH:mm:ss"、"YYYY-MM-DD HH:mm"、"YYYY-MM-DD HH:mm:ss"
// 填 "now" 表示跳过倒计时立即开始（适合已开售测试或手动触发）
// 留空 "" 则启动时弹窗输入（弹窗中同样支持输入 "now" 或留空直接点确定立即开始）
var defaultSellTime = "";

// 开抢前提前触发毫秒数（用于抵消 UI 刷新与网络延迟，建议 30~80ms，默认 45ms）
const preStartAdvanceMs = 45;

// 实名观演人兜底列表（可选，多个姓名用英文或中文逗号分隔，例如 "张三,李四"）
// 留空 "" 时默认依赖大麦「抢票攻略」已自动勾选的观演人；若订单页未自动勾选，可在此填写姓名做安全兜底勾选
var targetViewers = "";

// 锁单进入支付页（或需人工接管验证/选座）时是否响铃提醒
const isRingingBell = true;
// 锁单支付提醒响铃时长（毫秒）
const RING_DURATION_MS = 10000;
// 安全验证/选座人工接管短提示铃时长（毫秒）
const ALERT_RING_DURATION_MS = 2500;

// 可选 Webhook 通知地址（支持飞书 / 企业微信 / 钉钉机器人；锁单进入支付页时自动推送，留空不推送）
const webHookNoticeUrl = "";

// ---------- 可选手动像素坐标覆盖（vivo X200 Pro 1260×2800 + 大麦 v9.0.40 实机校准）----------
// 默认 0 表示优先通过控件 / 容器 bounds 中心点击，仅在控件与容器都不可见时按屏幕比例兜底：
//   - DetailBuy   (详情页底部主按钮容器 trade_project_detail_purchase_status_bar_container_fl)：1260×2800 对应 (798, 2626)
//   - SkuConfirm  (票档弹窗底部确认容器 btn_buy_view)：1260×2800 对应 (982, 2632)
//   - OrderSubmit (订单页右下角「立即提交」)：1260×2800 对应 (959, 2632)
// 如需覆盖，可在系统开发者选项开启「指针位置」读取按钮中心坐标并填入正整数
const DetailBuyX = 0;
const DetailBuyY = 0;
const DETAIL_BUY_X_RATIO = 0.633;
const DETAIL_BUY_Y_RATIO = 0.938;

const SkuConfirmX = 0;
const SkuConfirmY = 0;
const SKU_CONFIRM_X_RATIO = 0.779;
const SKU_CONFIRM_Y_RATIO = 0.940;

const OrderSubmitX = 0;
const OrderSubmitY = 0;
const ORDER_SUBMIT_X_RATIO = 0.761;
const ORDER_SUBMIT_Y_RATIO = 0.940;

// ---------- 安全节奏与熔断上限配置 ----------
// 点击坐标随机微抖动幅度（像素，正负区间内并严格限制在控件与屏幕范围内）
const CLICK_JITTER_PX = 4;
// 刚触发开抢后的按钮轮询间隔（毫秒，避免零休眠死循环）
const WAIT_POLL_MS = 20;
// 常规状态动作点击基础间隔（毫秒）及附加随机抖动上限（毫秒）
const ACTION_PACE_MS = 70;
const ACTION_PACE_JITTER_MS = 25;
// 拥堵/排队页刷新点击基础间隔（毫秒）及附加随机抖动上限（毫秒）
const CONGESTION_PACE_MS = 180;
const CONGESTION_JITTER_MS = 60;
// 状态机最大动作步数上限与订单页最大提交尝试上限（防异常页/售罄死循环）
const maxStateSteps = 400;
const maxSubmitAttempts = 120;
// 连续无匹配/等待态轮询上限（约 20ms * 750 = 15 秒，防停留在错误页面无限等待）
const MAX_IDLE_POLLS = 750;
// 遇到安全验证/滑块时单次最长等待人工处理时间（毫秒）及最大等待轮次
const CAPTCHA_WAIT_TIMEOUT_MS = 60000;
const CAPTCHA_POLL_MS = 300;
const MAX_CAPTCHA_ROUNDS = 3;

// ==================== 内部常量与状态 ====================

const DEFAULT_SCREEN_W = 1260;
const DEFAULT_SCREEN_H = 2800;
const BEIJING_OFFSET_MS = 8 * 60 * 60 * 1000;
const DAMAI_PACKAGE_NAME = "cn.damai";
const EXTERNAL_PAYMENT_PACKAGES = ["com.eg.android.AlipayGphone", "com.tencent.mm"];

// 状态枚举（严格按优先级 0 -> 6 判定）
const STATE_PAYMENT = "PAYMENT";
const STATE_CAPTCHA = "CAPTCHA";
const STATE_SEAT_SELECTION = "SEAT_SELECTION";
const STATE_CONGESTION = "CONGESTION";
const STATE_ORDER_SUBMIT = "ORDER_SUBMIT";
const STATE_SKU_CONFIRM = "SKU_CONFIRM";
const STATE_DETAIL_CTA = "DETAIL_CTA";
const STATE_IDLE = "IDLE";

// State 0: 支付/收银台关键词（强收银台关键词短文案直接命中；支付宝/微信支付/选择支付方式需排除详情页/SKU/订单确认页）
const STRONG_PAYMENT_KEYWORDS = ["收银台", "确认支付", "立即付款", "确认付款", "等待付款"];
const PAY_METHOD_REGEX = /^\s*(支付宝|微信支付|支付宝支付|请?选择支付方式)(\s*[（(][^）)]{1,8}[）)])?\s*$/;

// State 1: 安全验证/滑块人机验证关键词（严禁任何绕过，发现即停并交由人工处理）
const CAPTCHA_KEYWORDS = [
    "安全验证", "拖动滑块", "滑动验证", "拼图验证",
    "人机验证", "请完成验证", "验证一下", "向右滑动", "按住滑块"
];

// State 2: 选座购买页面关键词（仅匹配显式选座按钮或选座页文案，排除详情页“自助选座”元数据标签）
const SEAT_SELECTION_KEYWORDS = ["选座购买", "请选择座位", "确认选座"];

// State 3: 大麦拥堵/排队页关键词（仅允许点击刷新/重试，绝对禁止点击报错或返回）
const CONGESTION_REFRESH_KEYWORDS = ["努力刷新", "再试一次", "重试"];
const CONGESTION_CONTEXT_KEYWORDS = ["前方拥挤", "排队人数太多", "人太多了", "挤爆了", "网络开小差", "当前排队人数过多"];
const FORBIDDEN_CONGESTION_KEYWORDS = ["报错", "返回", "取消", "退出"];
const BENIGN_MODAL_KEYWORDS = ["我知道了", "知道了"];

// State 4: 订单提交页关键词（兼容大麦 v9.0.40 标题「确认购买」）
const ORDER_SUBMIT_LABELS = ["立即提交", "提交订单", "确认无误", "立即提交订单"];
const ORDER_SUBMIT_REGEX = /^\s*(立即提交|提交订单|确认无误|立即提交订单)(\s*[¥￥(（]*\s*\d+(\.\d+)?\s*[元)）]*)?\s*$/;
const ORDER_PAGE_PRIMARY_KEYWORDS = ["确认购买", "确认订单", "订单确认", "订单总额"];
const ORDER_PAGE_VIEWER_KEYWORDS = ["实名观演人", "观演人", "观演人信息"];

// State 5: SKU / 场次票档确认弹窗关键词
const SKU_CONFIRM_LABELS = ["确定", "确认", "确认选票"];
const SKU_CONFIRM_REGEX = /^\s*(确定|确认|确认选票)(\s*[¥￥(（]*\s*\d+(\.\d+)?\s*[元张份)）]*)?\s*$/;
const SKU_SHEET_BUY_LABELS = ["立即预订", "立即购买"];
const SKU_PRICE_MARKERS = ["¥", "￥"];
const SKU_SESSION_HEADER_REGEX = /^\s*(选择)?场次(\s*[（(]\d+[）)])?\s*$/;
const SKU_TIER_HEADER_REGEX = /^\s*(选择)?票档(\s*[（(]\d+[）)])?\s*$/;
const SKU_QUANTITY_HEADER_REGEX = /^\s*(购买)?数量\s*$/;

// State 6: 演出详情页开抢 CTA 关键词
const DETAIL_CTA_LABELS = ["立即预订", "立即购买", "立即购票", "特惠购票", "立即抢购"];
const DETAIL_CTA_REGEX = /^\s*(立即预订|立即购买|立即购票|特惠购票|立即抢购)([\s\n¥￥(（][\s\S]*)?$/;
const NEGATIVE_CONTEXT_KEYWORDS = ["不支持", "不可", "暂未", "已结束", "未开售"];

// State 7: 详情页等待态/售罄态/详情页特征辅助标识
const PRE_OPEN_KEYWORDS = ["即将开抢", "距离开抢", "开抢倒计时", "预约抢票", "已预约", "已添加日历", "开抢提醒"];
const PRE_OPEN_SELL_TIME_REGEX = /^\s*\d{1,2}月\d{1,2}日[\s\d:：]*开抢\s*$/;
const SOLD_OUT_KEYWORDS = ["缺货登记", "已售罄", "暂无余票", "已下架", "已售完"];
const DETAIL_CHROME_KEYWORDS = ["想看", "客服", "帮助", "演出介绍", "购票须知", "场馆"];

// 大麦 v9.0.40 实机校准控件 ID 后缀（适配 SafeTouchLinearLayout / DMSafeLabelView / SafeTextView 隐藏文字子节点的场景）
const DAMAI_DETAIL_BUY_CONTAINER_ID = "trade_project_detail_purchase_status_bar_container_fl";
const DAMAI_COUNTDOWN_LAYOUT_ID = "id_new_project_normal_count_down_layout";
const DAMAI_COUNTDOWN_SELL_TIME_ID = "id_project_count_sell_time";
const DAMAI_SKU_BUY_BTN_ID = "btn_buy_view";
const DAMAI_SKU_PERFORM_NAME_ID = "tv_perform_name";
const DAMAI_SKU_PRICE_NAME_ID = "tv_price_name";
const DAMAI_SKU_PRICE_VALUE_ID = "tv_price";
const DAMAI_SKU_TRANSLUCENT_ID = "view_translucent";
const DAMAI_ORDER_TITLE_ID = "order_activity_title";
// 模拟人工短按压时长区间（毫秒），避免 SafeTouch 控件过滤 1ms 瞬点
const HUMAN_PRESS_MIN_MS = 35;
const HUMAN_PRESS_MAX_MS = 65;

var OWN_PACKAGE_NAME = "";
try {
    OWN_PACKAGE_NAME = context.getPackageName() || "";
} catch (e) {
    OWN_PACKAGE_NAME = "";
}

var isRunning = true;
var activeMediaPlayers = [];

events.on("exit", function () {
    cleanupAll();
});

main();

// ==================== 主流程 ====================

function main() {
    var screen = getScreenSize();
    dockConsoleTopLeft(screen);
    if (autoLaunchApp) {
        try {
            app.launchApp("大麦");
        } catch (e) {
            console.warn("自动启动大麦失败，请手动通过多任务切回大麦演出详情页：" + (e && e.message ? e.message : e));
        }
    }
    var detailPoint = getProportionalPoint(DetailBuyX, DetailBuyY, DETAIL_BUY_X_RATIO, DETAIL_BUY_Y_RATIO, screen.w, screen.h);
    var skuPoint = getProportionalPoint(SkuConfirmX, SkuConfirmY, SKU_CONFIRM_X_RATIO, SKU_CONFIRM_Y_RATIO, screen.w, screen.h);
    var orderPoint = getProportionalPoint(OrderSubmitX, OrderSubmitY, ORDER_SUBMIT_X_RATIO, ORDER_SUBMIT_Y_RATIO, screen.w, screen.h);

    console.log("========== 大麦首发预选卡点脚本启动 ==========");
    console.log("设备分辨率: " + screen.w + "x" + screen.h + " | 调试演练模式(isDebug): " + isDebug);
    console.log("比例兜底坐标 -> 详情CTA:(" + detailPoint.x + "," + detailPoint.y +
        ") SKU确认:(" + skuPoint.x + "," + skuPoint.y +
        ") 订单提交:(" + orderPoint.x + "," + orderPoint.y + ")");
    console.log("提示：请将 AutoX.js 悬浮控制台拖至屏幕【左上角】，避免遮挡大麦底部操作按钮！");

    if (isDebug) {
        console.log("【演练诊断模式 isDebug=true】将打印可见动作/底部控件摘要，到达订单提交页立即安全退出，绝不点击最终提交/支付按钮！");
    }

    try {
        var sellInput = resolveSellTimeInput();
        if (sellInput === null) {
            return;
        }

        // 1. 同步大麦 MTOP 服务器时间偏差（3 次采样取最低 RTT，失败自动降级本地时钟）
        var timeOffset = 0;
        if (!isImmediateStartInput(sellInput)) {
            timeOffset = syncServerTimeOffset(3, 0);
            var parsedTimestamp = parseSellTimestamp(sellInput, Date.now() + timeOffset);
            if (isNaN(parsedTimestamp)) {
                console.error("开抢时间解析失败：" + sellInput);
                return;
            }

            var advanceMs = typeof preStartAdvanceMs === "number" && !isNaN(preStartAdvanceMs) && preStartAdvanceMs >= 0
                ? preStartAdvanceMs
                : 45;
            var startTimestamp = parsedTimestamp - advanceMs;
            console.log("目标开抢时间(UTC+8)：" + convertToTime(parsedTimestamp));
            console.log("实际触发时间(提前 " + advanceMs + "ms)：" + convertToTime(startTimestamp));
            console.log("倒计时等待中，请停留在目标演出详情页并确保已完成大麦「抢票攻略」预选...");

            timeOffset = waitUntilStart(startTimestamp, timeOffset);
            if (!isRunning) {
                return;
            }
        } else {
            console.log("已选择立即开始模式，跳过倒计时直接进入抢票状态机！");
        }

        console.log("开始执行抢票状态机！当前校准时间(UTC+8)：" + convertToTime(Date.now() + timeOffset));
        var fallbackPoints = {
            detail: detailPoint,
            sku: skuPoint,
            order: orderPoint
        };
        var result = runBookingStateMachine(fallbackPoints);
        console.log("抢票状态机结束，状态：" + result + "，时间(UTC+8)：" + convertToTime(Date.now() + timeOffset));
    } catch (e) {
        console.error("脚本运行发生异常：" + (e && e.message ? e.message : e));
    } finally {
        cleanupAll();
    }
}

// ==================== 状态机核心 ====================

function runBookingStateMachine(fallbackPoints) {
    var targetViewerList = splitNonEmpty(targetViewers);
    var viewerHandledMap = {};
    var viewerMissCounts = {};

    var stateSteps = 0;
    var submitAttempts = 0;
    var congestionClicks = 0;
    var skuClicks = 0;
    var detailClicks = 0;
    var consecutiveIdlePolls = 0;
    var captchaRounds = 0;
    var lastDebugDumpedStage = "";

    while (isRunning && stateSteps < maxStateSteps) {
        var detected = detectCurrentState();

        // ---------- State 0: 已到达支付/收银台（最高优先级，立即停手）----------
        if (detected.state === STATE_PAYMENT) {
            console.log("【已进入支付/收银台】触发原因：" + detected.reason + "，已立即停止所有自动点击，请尽快完成支付！");
            notifyPaymentReached(detected.reason);
            return "payment_reached";
        }

        // ---------- State 1: 安全验证/滑块/人机验证（严禁绕过，立即暂停等人工）----------
        if (detected.state === STATE_CAPTCHA) {
            consecutiveIdlePolls = 0;
            captchaRounds++;
            var captchaRes = waitForManualCaptcha(detected.keyword, captchaRounds);
            if (captchaRes === "payment") {
                console.log("【已进入支付/收银台】验证后检测到已进入支付流程，立即停止点击并通知！");
                notifyPaymentReached("post_captcha_payment");
                return "payment_reached";
            }
            if (captchaRes !== "cleared") {
                return "captcha_manual_handoff";
            }
            continue;
        }

        // ---------- State 2: 选座购买页面（停止自动点击并响铃交人工选座）----------
        if (detected.state === STATE_SEAT_SELECTION) {
            console.log("【检测到选座页面(" + detected.keyword + ")】已停止自动点击，请立即手动选择座位并提交！");
            notifyManualHandoff("检测到选座页面(" + detected.keyword + ")，请手动选座");
            return "seat_selection_handoff";
        }

        // ---------- State 3: 大麦拥堵/排队页与良性提示弹窗 ----------
        if (detected.state === STATE_CONGESTION) {
            consecutiveIdlePolls = 0;
            stateSteps++;
            if (detected.action === "refresh" && detected.node) {
                var refreshMode = clickWidgetSmart(detected.node);
                congestionClicks++;
                if (congestionClicks === 1 || congestionClicks % 10 === 0) {
                    console.log("【拥堵刷新】点击「" + detected.label + "」(" + (refreshMode || "retry") + ")，累计 " + congestionClicks + " 次");
                }
                sleep(paceWithJitter(CONGESTION_PACE_MS, CONGESTION_JITTER_MS));
            } else if (detected.action === "dismiss" && detected.node) {
                var dismissMode = clickWidgetSmart(detected.node);
                console.log("【提示弹窗】已点击关闭「" + detected.label + "」(" + (dismissMode || "retry") + ")");
                sleep(paceWithJitter(ACTION_PACE_MS, ACTION_PACE_JITTER_MS));
            } else {
                if (stateSteps === 1 || stateSteps % 15 === 0) {
                    console.log("【拥堵排队中】检测到「" + detected.label + "」，等待刷新按钮出现（不点报错/返回）...");
                }
                sleep(paceWithJitter(CONGESTION_PACE_MS, CONGESTION_JITTER_MS));
            }
            continue;
        }

        // ---------- State 4: 订单提交页 ----------
        if (detected.state === STATE_ORDER_SUBMIT) {
            consecutiveIdlePolls = 0;

            if (isDebug) {
                console.log("【调试演练模式 isDebug=true】已安全到达订单提交页，按安全规则停止，绝不点击最终提交/支付按钮！");
                dumpPageDiagnostics("State 4 - 订单提交页", detected.node);
                if (targetViewerList.length > 0) {
                    inspectViewersInDebug(targetViewerList);
                }
                return "debug_stopped_at_order";
            }

            if (submitAttempts >= maxSubmitAttempts) {
                console.warn("已达到最大提交订单尝试次数(" + maxSubmitAttempts + ")，可能遇到库存不足、排队拥堵或需人工核对，请手动接管！");
                notifyManualHandoff("订单提交达到上限，请手动检查");
                return "max_submit_attempts";
            }

            // 若配置了实名观演人兜底列表，安全尝试勾选尚未选中的目标观演人
            if (targetViewerList.length > 0) {
                trySelectTargetViewers(targetViewerList, viewerHandledMap, viewerMissCounts);
            }

            var submitResult = executeOrderSubmit(detected.node, fallbackPoints.order);
            if (submitResult === "debug_stop") {
                return "debug_stopped_at_order";
            }
            stateSteps++;
            submitAttempts++;
            if (submitAttempts === 1 || submitAttempts % 15 === 0) {
                console.log("【订单提交】第 " + submitAttempts + "/" + maxSubmitAttempts + " 次点击提交（方式：" + submitResult + "）");
            }
            sleep(paceWithJitter(ACTION_PACE_MS, ACTION_PACE_JITTER_MS));
            continue;
        }

        // ---------- State 5: SKU / 场次票档确认弹窗 ----------
        if (detected.state === STATE_SKU_CONFIRM) {
            consecutiveIdlePolls = 0;
            if (isDebug && lastDebugDumpedStage !== STATE_SKU_CONFIRM) {
                lastDebugDumpedStage = STATE_SKU_CONFIRM;
                dumpPageDiagnostics("State 5 - SKU/票档确认页", detected.node);
            }

            if (detected.unselectedPriceZero) {
                if (skuClicks === 0) {
                    skuClicks = 1;
                    console.warn("【SKU等待选档】检测到当前 SKU 总价为 ¥0 且确认按钮处于置灰态（未预选票档），请手动点选一个有票票档，选中后脚本将自动继续点击确认...");
                }
                sleep(paceWithJitter(CONGESTION_PACE_MS, CONGESTION_JITTER_MS));
                continue;
            }

            stateSteps++;
            skuClicks++;
            var skuClickMode = null;
            if (detected.node) {
                skuClickMode = clickWidgetSmart(detected.node);
            }
            if (!skuClickMode) {
                if (isDebug) {
                    console.log("【调试模式】SKU 弹窗未找到可点确认控件（兜底坐标建议：" +
                        fallbackPoints.sku.x + "," + fallbackPoints.sku.y + "），调试模式下不执行盲点。");
                    sleep(paceWithJitter(CONGESTION_PACE_MS, CONGESTION_JITTER_MS));
                    continue;
                }
                clickFallbackPoint(fallbackPoints.sku);
                skuClickMode = "fallback_coord";
            }
            if (skuClicks === 1 || skuClicks % 15 === 0) {
                console.log("【SKU确认】点击确认「" + (detected.label || "确定") + "」（方式：" + skuClickMode + "，累计 " + skuClicks + " 次）");
            }
            sleep(paceWithJitter(ACTION_PACE_MS, ACTION_PACE_JITTER_MS));
            continue;
        }

        // ---------- State 6: 演出详情页开抢 CTA ----------
        if (detected.state === STATE_DETAIL_CTA) {
            consecutiveIdlePolls = 0;
            if (isDebug && lastDebugDumpedStage !== STATE_DETAIL_CTA) {
                lastDebugDumpedStage = STATE_DETAIL_CTA;
                dumpPageDiagnostics("State 6 - 演出详情页CTA", detected.node);
            }

            stateSteps++;
            detailClicks++;
            var ctaMode = clickWidgetSmart(detected.node);
            if (!ctaMode && !isDebug) {
                clickFallbackPoint(fallbackPoints.detail);
                ctaMode = "fallback_coord";
            }
            if (detailClicks === 1 || detailClicks % 10 === 0) {
                console.log("【详情页CTA】点击「" + detected.label + "」（方式：" + (ctaMode || "skipped") + "，累计 " + detailClicks + " 次）");
            }
            sleep(paceWithJitter(ACTION_PACE_MS, ACTION_PACE_JITTER_MS));
            continue;
        }

        // ---------- State 7: 等待态 / 过渡态 / 未匹配 ----------
        consecutiveIdlePolls++;

        if (isDebug && consecutiveIdlePolls === 5 && lastDebugDumpedStage !== STATE_IDLE) {
            lastDebugDumpedStage = STATE_IDLE;
            dumpPageDiagnostics("State 7 - 等待/未匹配页面", null);
        }

        // 仅在正式模式、位于大麦 App、非预售等待态、非售罄态、且明确检测到详情页元素但按钮控件缺失时，谨慎启用详情页比例兜底坐标
        if (
            !isDebug &&
            detected.pkg === DAMAI_PACKAGE_NAME &&
            detected.hasDetailChrome &&
            !detected.isPreOpen &&
            !detected.isSoldOut &&
            consecutiveIdlePolls >= 5 &&
            consecutiveIdlePolls % 5 === 0
        ) {
            stateSteps++;
            detailClicks++;
            clickFallbackPoint(fallbackPoints.detail);
            if (detailClicks === 1 || detailClicks % 10 === 0) {
                console.log("【详情页兜底】未发现开抢控件但位于大麦详情页，执行比例坐标点击(" +
                    fallbackPoints.detail.x + "," + fallbackPoints.detail.y + ")，累计 " + detailClicks + " 次");
            }
            sleep(paceWithJitter(ACTION_PACE_MS, ACTION_PACE_JITTER_MS));
            continue;
        }

        if (consecutiveIdlePolls === 1 || consecutiveIdlePolls % 100 === 0) {
            if (detected.isPreOpen) {
                console.log("等待详情页开抢按钮翻转为可购买状态...（已轮询 " + consecutiveIdlePolls + " 次）");
            } else if (detected.isSoldOut) {
                console.log("当前页面显示缺货/售罄状态，持续短时观察中...（已轮询 " + consecutiveIdlePolls + "/" + MAX_IDLE_POLLS + "）");
            } else {
                console.log("等待页面加载或切换... 当前包名：" + (detected.pkg || "未知") +
                    "（已轮询 " + consecutiveIdlePolls + "/" + MAX_IDLE_POLLS + "）");
            }
        }

        if (consecutiveIdlePolls >= MAX_IDLE_POLLS) {
            console.warn("连续等待/无匹配达到上限(" + MAX_IDLE_POLLS + " 次)，已安全停止。请检查手机当前页面状态！");
            return "idle_timeout";
        }

        sleep(WAIT_POLL_MS);
    }

    if (!isRunning) {
        return "stopped_by_user";
    }
    console.warn("已达到状态机最大动作步数上限(" + maxStateSteps + ")，为防止异常死循环已自动停止，请手动检查页面！");
    return "max_state_steps";
}

/**
 * 严格按优先级 0 -> 6 识别当前页面所处状态
 */
function detectCurrentState() {
    var pkg = getCurrentPackageSafe();

    // Priority 0: 支付/收银台判定（最高优先级）
    var paymentReason = detectPaymentReached(pkg);
    if (paymentReason) {
        return { state: STATE_PAYMENT, reason: paymentReason, pkg: pkg };
    }

    // Priority 1: 安全验证/滑块/人机校验判定（零绕过）
    var captchaKw = findMatchedKeyword(CAPTCHA_KEYWORDS, false);
    if (captchaKw) {
        return { state: STATE_CAPTCHA, keyword: captchaKw, pkg: pkg };
    }

    // Priority 2: 选座购买页面判定（短文案且排除负向说明，交由人工）
    var seatKw = findMatchedKeyword(SEAT_SELECTION_KEYWORDS, true, 16);
    if (seatKw) {
        return { state: STATE_SEAT_SELECTION, keyword: seatKw, pkg: pkg };
    }

    // Priority 3: 拥堵/排队页（仅允许努力刷新/再试一次/重试，禁止报错/返回）与良性弹窗
    var congestionRefresh = findCongestionRefreshButton();
    if (congestionRefresh) {
        return {
            state: STATE_CONGESTION,
            action: "refresh",
            label: congestionRefresh.label,
            node: congestionRefresh.node,
            pkg: pkg
        };
    }
    var congestionCtxKw = findMatchedKeyword(CONGESTION_CONTEXT_KEYWORDS, false);
    if (congestionCtxKw) {
        return {
            state: STATE_CONGESTION,
            action: "wait",
            label: congestionCtxKw,
            node: null,
            pkg: pkg
        };
    }
    var modalDismiss = findBenignModalButton();
    if (modalDismiss) {
        return {
            state: STATE_CONGESTION,
            action: "dismiss",
            label: modalDismiss.label,
            node: modalDismiss.node,
            pkg: pkg
        };
    }

    // Priority 4: 订单提交页判定
    var orderSubmitBtn = findOrderSubmitButton();
    if (orderSubmitBtn) {
        return { state: STATE_ORDER_SUBMIT, node: orderSubmitBtn, pkg: pkg };
    }
    if (hasOrderPageContext()) {
        return { state: STATE_ORDER_SUBMIT, node: null, pkg: pkg };
    }

    // Priority 5: SKU / 场次票档确认弹窗判定
    var skuMatch = detectSkuConfirmState();
    if (skuMatch) {
        return {
            state: STATE_SKU_CONFIRM,
            node: skuMatch.node,
            label: skuMatch.label,
            unselectedPriceZero: Boolean(skuMatch.unselectedPriceZero),
            pkg: pkg
        };
    }

    // Priority 6: 演出详情页开抢 CTA 判定
    var detailCta = findDetailCtaButton();
    if (detailCta) {
        return { state: STATE_DETAIL_CTA, node: detailCta.node, label: detailCta.label, pkg: pkg };
    }

    // Priority 7: 等待态/过渡态辅助信息
    return {
        state: STATE_IDLE,
        pkg: pkg,
        isPreOpen: hasPreOpenMarkers(),
        isSoldOut: hasBottomSoldOutMarkers(),
        hasDetailChrome: hasDetailChrome()
    };
}

/**
 * 纯函数优先级分类器（用于结构化状态判定与逻辑验证）
 * 严格遵循：Payment(0) > Captcha(1) > Seat(2) > Congestion(3) > OrderSubmit(4) > SkuConfirm(5) > DetailCTA(6) > Idle(7)
 */
function classifyStateFromSignals(signals) {
    if (!signals) {
        return STATE_IDLE;
    }
    if (
        isExternalPaymentPackage(signals.pkg) ||
        signals.hasStrongCashierText ||
        (
            signals.hasPayMethodText &&
            !signals.hasOrderSubmit &&
            !signals.hasOrderPageContext &&
            !signals.hasSkuConfirm &&
            !signals.hasDetailCta &&
            !signals.hasDetailChrome &&
            !signals.isPreOpen
        )
    ) {
        return STATE_PAYMENT;
    }
    if (signals.hasCaptcha) {
        return STATE_CAPTCHA;
    }
    if (signals.hasSeatSelection) {
        return STATE_SEAT_SELECTION;
    }
    if (signals.hasCongestionRefresh || signals.hasCongestionContext || signals.hasBenignModal) {
        return STATE_CONGESTION;
    }
    if (signals.hasOrderSubmit || signals.hasOrderPageContext) {
        return STATE_ORDER_SUBMIT;
    }
    if (signals.hasSkuConfirm) {
        return STATE_SKU_CONFIRM;
    }
    if (signals.hasDetailCta) {
        return STATE_DETAIL_CTA;
    }
    return STATE_IDLE;
}

// ==================== 各状态检测与动作辅助 ====================

function isExternalPaymentPackage(pkg) {
    if (!pkg) {
        return false;
    }
    for (var i = 0; i < EXTERNAL_PAYMENT_PACKAGES.length; i++) {
        if (pkg === EXTERNAL_PAYMENT_PACKAGES[i]) {
            return true;
        }
    }
    return false;
}

function detectPaymentReached(pkg) {
    if (isExternalPaymentPackage(pkg)) {
        return "外部支付应用(" + pkg + ")";
    }
    var strongKw = findMatchedKeyword(STRONG_PAYMENT_KEYWORDS, true, 24);
    if (strongKw) {
        return "收银台文案(" + strongKw + ")";
    }
    var payMethodNode = findExternalNode(textMatches(PAY_METHOD_REGEX)) || findExternalNode(descMatches(PAY_METHOD_REGEX));
    if (payMethodNode) {
        // 排除未提交前的详情页（促销文案/预约态）、SKU 弹窗与订单确认页上的支付方式选项
        if (
            !findOrderSubmitButton() &&
            !hasOrderPageContext() &&
            !detectSkuConfirmState() &&
            !findDetailCtaButton() &&
            !hasDetailChrome() &&
            !hasPreOpenMarkers()
        ) {
            return "支付方式页(" + getNodeLabel(payMethodNode) + ")";
        }
    }
    return null;
}

function hasDetailChrome() {
    if (findVisibleExternalByIdEndsWith(DAMAI_DETAIL_BUY_CONTAINER_ID, 20) !== null) {
        return true;
    }
    return findMatchedKeyword(DETAIL_CHROME_KEYWORDS, false, 12) !== null;
}

function hasPreOpenMarkers() {
    // 大麦 v9.0.40 倒计时横幅容器（未开抢时高度 ~308px，开抢瞬间归零消失）
    if (findVisibleExternalByIdEndsWith(DAMAI_COUNTDOWN_LAYOUT_ID, 20) !== null) {
        return true;
    }
    if (findVisibleExternalByIdEndsWith(DAMAI_COUNTDOWN_SELL_TIME_ID, 8) !== null) {
        return true;
    }
    if (findExternalNode(textMatches(PRE_OPEN_SELL_TIME_REGEX)) || findExternalNode(descMatches(PRE_OPEN_SELL_TIME_REGEX))) {
        return true;
    }
    return findMatchedKeyword(PRE_OPEN_KEYWORDS, false, 20) !== null;
}

function hasBottomSoldOutMarkers() {
    var screen = getScreenSize();
    var minY = Math.round(screen.h * 0.75);
    for (var i = 0; i < SOLD_OUT_KEYWORDS.length; i++) {
        var kw = SOLD_OUT_KEYWORDS[i];
        var node = findBestExternalNode(textContains(kw), minY) || findBestExternalNode(descContains(kw), minY);
        if (node) {
            var label = getNodeLabel(node);
            if (label && label.length <= 16) {
                return true;
            }
        }
    }
    return false;
}

/**
 * 检测到安全验证/滑块时严格暂停点击并等待人工完成
 * 返回："cleared"（验证消失恢复）| "payment"（已进支付页）| "timeout"（超时/超次停止）| "stopped"（脚本退出）
 */
function waitForManualCaptcha(keyword, round) {
    if (round > MAX_CAPTCHA_ROUNDS) {
        console.warn("【安全验证/人机验证(" + keyword + ")】连续触发超过上限(" + MAX_CAPTCHA_ROUNDS + " 次)，已停止自动点击，请人工接管完成购票！");
        vibrateSafe(800);
        if (isRingingBell) {
            ringingBell(ALERT_RING_DURATION_MS, null);
        }
        return "timeout";
    }

    console.warn("【安全验证/人机验证(" + keyword + ")】已立即暂停所有自动点击！（第 " + round + "/" + MAX_CAPTCHA_ROUNDS + " 次）");
    console.warn("请立即在手机屏幕手动完成验证，脚本绝不尝试自动绕过，验证通过后将自动恢复...");

    // 每次遇到验证触发一次震动与短响铃提醒（若用户快速完成验证则提前停铃）
    vibrateSafe(600);
    if (isRingingBell) {
        ringingBell(ALERT_RING_DURATION_MS, function () {
            return !isCaptchaStillVisible() || detectPaymentReached(getCurrentPackageSafe()) !== null;
        });
    }

    var deadline = Date.now() + CAPTCHA_WAIT_TIMEOUT_MS;
    while (isRunning && Date.now() < deadline) {
        if (detectPaymentReached(getCurrentPackageSafe()) !== null) {
            return "payment";
        }
        if (!isCaptchaStillVisible()) {
            console.log("安全验证已消失，恢复抢票状态机...");
            sleep(150);
            return "cleared";
        }
        sleep(CAPTCHA_POLL_MS);
    }

    if (!isRunning) {
        return "stopped";
    }
    console.warn("等待手动完成安全验证超时(" + Math.round(CAPTCHA_WAIT_TIMEOUT_MS / 1000) + "秒)，已停止自动点击，请人工接管！");
    return "timeout";
}

function isCaptchaStillVisible() {
    return findMatchedKeyword(CAPTCHA_KEYWORDS, false) !== null;
}

function isForbiddenCongestionText(label) {
    if (!label) {
        return false;
    }
    var str = String(label);
    for (var i = 0; i < FORBIDDEN_CONGESTION_KEYWORDS.length; i++) {
        if (str.indexOf(FORBIDDEN_CONGESTION_KEYWORDS[i]) !== -1) {
            return true;
        }
    }
    return false;
}

function isNegativeContextText(label) {
    if (!label) {
        return false;
    }
    var str = String(label);
    for (var i = 0; i < NEGATIVE_CONTEXT_KEYWORDS.length; i++) {
        if (str.indexOf(NEGATIVE_CONTEXT_KEYWORDS[i]) !== -1) {
            return true;
        }
    }
    return false;
}

function findCongestionRefreshButton() {
    for (var i = 0; i < CONGESTION_REFRESH_KEYWORDS.length; i++) {
        var kw = CONGESTION_REFRESH_KEYWORDS[i];
        var candidates = findExternalNodes(textContains(kw)).concat(findExternalNodes(descContains(kw)));
        for (var j = 0; j < candidates.length; j++) {
            var node = candidates[j];
            var label = getNodeLabel(node);
            if (!label || label.length > 16) {
                continue;
            }
            if (isForbiddenCongestionText(label)) {
                continue;
            }
            return { label: label, node: node };
        }
    }
    return null;
}

function findBenignModalButton() {
    for (var i = 0; i < BENIGN_MODAL_KEYWORDS.length; i++) {
        var kw = BENIGN_MODAL_KEYWORDS[i];
        var node = findExternalNode(text(kw)) || findExternalNode(desc(kw));
        if (node) {
            var label = getNodeLabel(node);
            if (!isForbiddenCongestionText(label)) {
                return { label: kw, node: node };
            }
        }
    }
    return null;
}

function findOrderSubmitButton() {
    var screen = getScreenSize();
    var minY = Math.round(screen.h * 0.55);

    for (var i = 0; i < ORDER_SUBMIT_LABELS.length; i++) {
        var label = ORDER_SUBMIT_LABELS[i];
        var exactNode = findBestExternalNode(text(label), minY) || findBestExternalNode(desc(label), minY);
        if (exactNode) {
            return exactNode;
        }
    }

    var regexNodes = findExternalNodes(textMatches(ORDER_SUBMIT_REGEX))
        .concat(findExternalNodes(descMatches(ORDER_SUBMIT_REGEX)));
    var best = pickBestLowerNode(regexNodes, minY);
    if (best) {
        return best;
    }
    return null;
}

function hasOrderPageContext() {
    var orderTitle = findVisibleExternalByIdEndsWith(DAMAI_ORDER_TITLE_ID, 10);
    if (orderTitle) {
        return true;
    }
    var hasPrimary = findMatchedKeyword(ORDER_PAGE_PRIMARY_KEYWORDS, true, 12) !== null;
    var hasViewer = findMatchedKeyword(ORDER_PAGE_VIEWER_KEYWORDS, true, 12) !== null;
    return hasPrimary && hasViewer && !hasDetailChrome();
}

function executeOrderSubmit(submitBtn, fallbackPoint) {
    // 二重安全锁：调试演练模式下绝对禁止点击最终提交或兜底坐标
    if (isDebug) {
        console.log("【调试模式 isDebug=true】已拦截最终提交动作，绝不点击提交/支付按钮！");
        return "debug_stop";
    }
    if (submitBtn) {
        var mode = clickWidgetSmart(submitBtn);
        if (mode) {
            return mode;
        }
    }
    clickFallbackPoint(fallbackPoint);
    return "fallback_coord";
}

function hasSkuHeaderRegex(regex) {
    var nodes = findExternalNodes(textMatches(regex)).concat(findExternalNodes(descMatches(regex)));
    for (var i = 0; i < nodes.length; i++) {
        var label = getNodeLabel(nodes[i]);
        if (label && label.indexOf("预选") === -1) {
            return true;
        }
    }
    return false;
}

function isSkuUnselectedZeroPrice() {
    var priceNode = findVisibleExternalByIdEndsWith(DAMAI_SKU_PRICE_VALUE_ID, 8);
    var translucentNode = findVisibleExternalByIdEndsWith(DAMAI_SKU_TRANSLUCENT_ID, 20);
    if (!priceNode || !translucentNode) {
        return false;
    }
    var priceStr = getNodeLabel(priceNode);
    return priceStr === "0" || priceStr === "0.0" || priceStr === "0.00";
}

function detectSkuConfirmState() {
    var screen = getScreenSize();
    var minY = Math.round(screen.h * 0.50);

    var hasPrice = findMatchedKeyword(SKU_PRICE_MARKERS, false) !== null;
    var hasSession = hasSkuHeaderRegex(SKU_SESSION_HEADER_REGEX) ||
        findVisibleExternalByIdEndsWith(DAMAI_SKU_PERFORM_NAME_ID, 8) !== null;
    var hasTier = hasSkuHeaderRegex(SKU_TIER_HEADER_REGEX) ||
        findVisibleExternalByIdEndsWith(DAMAI_SKU_PRICE_NAME_ID, 8) !== null;
    var hasQuantity = hasSkuHeaderRegex(SKU_QUANTITY_HEADER_REGEX);
    var hasSkuHeader = hasSession || hasTier || hasQuantity;
    var skuBuyBtn = findVisibleExternalByIdEndsWith(DAMAI_SKU_BUY_BTN_ID, 20);
    var hasSkuContext = hasPrice || hasSkuHeader || skuBuyBtn !== null;

    if (!hasSkuContext) {
        return null;
    }

    var unselectedZero = isSkuUnselectedZeroPrice();

    // 1. 优先匹配 SKU 弹窗中的「确定 / 确认 / 确认选票」按钮
    for (var i = 0; i < SKU_CONFIRM_LABELS.length; i++) {
        var label = SKU_CONFIRM_LABELS[i];
        var btn = findBestExternalNode(text(label), minY) || findBestExternalNode(desc(label), minY);
        if (btn) {
            return { node: btn, label: label, unselectedPriceZero: unselectedZero };
        }
    }
    var regexNodes = findExternalNodes(textMatches(SKU_CONFIRM_REGEX))
        .concat(findExternalNodes(descMatches(SKU_CONFIRM_REGEX)));
    var regexBest = pickBestLowerNode(regexNodes, minY);
    if (regexBest) {
        return { node: regexBest, label: getNodeLabel(regexBest), unselectedPriceZero: unselectedZero };
    }

    var onDetailOrPreOpen = hasDetailChrome() || hasPreOpenMarkers();

    // 2. 大麦 v9.0.40 适配：SKU 底部确认按钮封装在 DMSafeLabelView(id/btn_buy_view) + SafeTextView 内，
    //    无障碍树读取不到文字但外层 btn_buy_view 容器 bounds 精准可见；且不因其他票档显示「缺货登记」而误拒
    if (skuBuyBtn && (hasSkuHeader || hasPrice) && !onDetailOrPreOpen) {
        return { node: skuBuyBtn, label: "SKU确认(btn_buy_view)", unselectedPriceZero: unselectedZero };
    }

    // 3. 兼容部分大麦版本 SKU 底部直接显示「立即预订 / 立即购买」（排除详情页与预售等待态）
    if (!onDetailOrPreOpen && hasSkuHeader && (hasPrice || (hasSession && hasTier))) {
        for (var j = 0; j < SKU_SHEET_BUY_LABELS.length; j++) {
            var buyLabel = SKU_SHEET_BUY_LABELS[j];
            var buyBtn = findBestExternalNode(text(buyLabel), minY) || findBestExternalNode(desc(buyLabel), minY);
            if (buyBtn) {
                return { node: buyBtn, label: buyLabel, unselectedPriceZero: unselectedZero };
            }
        }
    }

    // 4. 明确处于 SKU 选择弹窗（同时出现标准“场次”与“票档”标题且非详情页/预选等待态），按钮控件不可读时走比例兜底
    if (hasSession && hasTier && !onDetailOrPreOpen) {
        return { node: null, label: "SKU确认(兜底)", unselectedPriceZero: unselectedZero };
    }

    return null;
}

function findDetailCtaButton() {
    var screen = getScreenSize();
    var lowerMinY = Math.round(screen.h * 0.65);

    // 优先匹配位于屏幕底部 35% 区域的精确 CTA 按钮
    for (var i = 0; i < DETAIL_CTA_LABELS.length; i++) {
        var label = DETAIL_CTA_LABELS[i];
        var lowerBtn = findBestExternalNode(text(label), lowerMinY) || findBestExternalNode(desc(label), lowerMinY);
        if (lowerBtn && !isNegativeContextText(getNodeLabel(lowerBtn))) {
            return { label: label, node: lowerBtn };
        }
    }

    // 兼容带换行或价格后缀的底部 CTA（如 "立即预订\n¥380起"）
    var regexNodes = findExternalNodes(textMatches(DETAIL_CTA_REGEX))
        .concat(findExternalNodes(descMatches(DETAIL_CTA_REGEX)));
    var filtered = [];
    for (var j = 0; j < regexNodes.length; j++) {
        var txt = getNodeLabel(regexNodes[j]);
        if (txt && txt.length <= 24 && !isNegativeContextText(txt)) {
            filtered.push(regexNodes[j]);
        }
    }
    var bestRegex = pickBestLowerNode(filtered, lowerMinY);
    if (bestRegex) {
        return { label: getNodeLabel(bestRegex), node: bestRegex };
    }

    // 大麦 v9.0.40 适配：详情页底部按钮封装在 SafeTouchLinearLayout + SafeTextView 中隐藏无障碍文字，
    // 当页面已非未开抢倒计时态且底部无售罄标签时，直接命中精准外层容器 trade_project_detail_purchase_status_bar_container_fl
    if (!hasPreOpenMarkers() && !hasBottomSoldOutMarkers()) {
        var containerNode = findVisibleExternalByIdEndsWith(DAMAI_DETAIL_BUY_CONTAINER_ID, 20);
        if (containerNode) {
            return { label: "详情页主按钮(SafeView容器)", node: containerNode };
        }
    }

    // 次优兜底：任意屏幕位置的精确按钮匹配（排除负向文案）
    for (var k = 0; k < DETAIL_CTA_LABELS.length; k++) {
        var fallbackLabel = DETAIL_CTA_LABELS[k];
        var anyBtn = findExternalNode(text(fallbackLabel)) || findExternalNode(desc(fallbackLabel));
        if (anyBtn && !isNegativeContextText(getNodeLabel(anyBtn))) {
            return { label: fallbackLabel, node: anyBtn };
        }
    }
    return null;
}

// ==================== 实名观演人兜底勾选 ====================

function trySelectTargetViewers(viewerNames, handledMap, missCounts) {
    for (var i = 0; i < viewerNames.length; i++) {
        var name = viewerNames[i];
        if (handledMap[name]) {
            continue;
        }
        var viewerNode = findViewerNode(name);
        if (!viewerNode) {
            missCounts[name] = (missCounts[name] || 0) + 1;
            if (missCounts[name] === 2) {
                console.warn("未在订单页找到指定观演人：" + name + "（请确认姓名与大麦实名信息一致）");
                handledMap[name] = true;
            }
            continue;
        }

        var checkBox = findRelatedCheckable(viewerNode);
        if (checkBox) {
            var alreadyChecked = false;
            try {
                alreadyChecked = Boolean(checkBox.checked());
            } catch (e) {
                alreadyChecked = false;
            }
            if (alreadyChecked) {
                console.log("【观演人】已自动勾选：" + name);
                handledMap[name] = true;
            } else {
                var cbMode = clickWidgetSmart(checkBox);
                console.log("【观演人】已尝试勾选：" + name + "（方式：" + (cbMode || "none") + "）");
                handledMap[name] = true;
                sleep(80);
            }
            continue;
        }

        if (isNodeOrParentSelected(viewerNode)) {
            console.log("【观演人】已处于选中状态：" + name);
            handledMap[name] = true;
            continue;
        }

        // 无原生 CheckBox 时，仅点击一次观演人标签/行并标记已处理，防止重试时反复反选
        var rowMode = clickWidgetSmart(viewerNode);
        console.log("【观演人】已点击观演人项：" + name + "（方式：" + (rowMode || "none") + "）");
        handledMap[name] = true;
        sleep(80);
    }
}

function inspectViewersInDebug(viewerNames) {
    for (var i = 0; i < viewerNames.length; i++) {
        var name = viewerNames[i];
        var viewerNode = findViewerNode(name);
        if (!viewerNode) {
            console.log("  [调试-观演人] 未找到：" + name);
            continue;
        }
        var cb = findRelatedCheckable(viewerNode);
        var stateStr = "未知状态(自定义控件)";
        if (cb) {
            try {
                stateStr = cb.checked() ? "已勾选(CheckBox)" : "未勾选(CheckBox)";
            } catch (e) {
                stateStr = "CheckBox读取异常";
            }
        } else if (isNodeOrParentSelected(viewerNode)) {
            stateStr = "已选中(selected=true)";
        }
        console.log("  [调试-观演人] 找到「" + name + "」-> " + stateStr);
    }
}

function findViewerNode(name) {
    var exact = findExternalNode(text(name)) || findExternalNode(desc(name));
    if (exact) {
        return exact;
    }
    var candidates = findExternalNodes(textContains(name)).concat(findExternalNodes(descContains(name)));
    for (var i = 0; i < candidates.length; i++) {
        var label = getNodeLabel(candidates[i]);
        if (label && label.length <= name.length + 8) {
            return candidates[i];
        }
    }
    return null;
}

function findRelatedCheckable(node) {
    if (!node) {
        return null;
    }
    try {
        if (isCheckableWidget(node)) {
            return node;
        }
        var containers = [];
        var p1 = node.parent();
        if (p1) {
            containers.push(p1);
            var p2 = p1.parent();
            if (p2) {
                containers.push(p2);
            }
        }
        for (var i = 0; i < containers.length; i++) {
            var c = containers[i];
            if (isCheckableWidget(c)) {
                return c;
            }
            var children = c.children();
            if (children) {
                for (var j = 0; j < children.length; j++) {
                    if (isCheckableWidget(children[j])) {
                        return children[j];
                    }
                }
            }
        }
    } catch (e) {
        // 忽略节点失效异常
    }
    return null;
}

function isCheckableWidget(node) {
    if (!node) {
        return false;
    }
    try {
        if (node.className() === "android.widget.CheckBox") {
            return true;
        }
        if (typeof node.checkable === "function" && node.checkable()) {
            return true;
        }
    } catch (e) {
        return false;
    }
    return false;
}

function isNodeOrParentSelected(node) {
    var cur = node;
    for (var depth = 0; depth < 3 && cur; depth++) {
        try {
            if (typeof cur.selected === "function" && cur.selected()) {
                return true;
            }
            cur = cur.parent();
        } catch (e) {
            break;
        }
    }
    return false;
}

// ==================== 外部应用节点查找与三级点击容错 ====================

function isExternalNode(node) {
    if (!node) {
        return false;
    }
    try {
        var pkg = node.packageName();
        if (!pkg) {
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
    } catch (e) {
        return false;
    }
}

function findExternalNodes(selector) {
    var result = [];
    try {
        var nodes = selector.find();
        if (!nodes) {
            return result;
        }
        nodes.forEach(function (node) {
            if (isExternalNode(node)) {
                result.push(node);
            }
        });
    } catch (e) {
        // 界面切换瞬间选择器可能抛异常，安全返回空数组
    }
    return result;
}

function findExternalNode(selector) {
    var nodes = findExternalNodes(selector);
    if (nodes.length === 0) {
        return null;
    }
    var screen = getScreenSize();
    for (var i = 0; i < nodes.length; i++) {
        if (hasValidOnScreenBounds(nodes[i], screen.w, screen.h)) {
            return nodes[i];
        }
    }
    return nodes[0];
}

function findBestExternalNode(selector, minY) {
    var nodes = findExternalNodes(selector);
    return pickBestLowerNode(nodes, minY);
}

/**
 * 按 resource-id 后缀查找可见且具有有效屏幕矩形的外部控件（过滤 height=0 的隐藏/GONE 容器）
 */
function findVisibleExternalByIdEndsWith(idSuffix, minHeight) {
    if (!idSuffix) {
        return null;
    }
    var minH = typeof minHeight === "number" && minHeight > 0 ? minHeight : 4;
    var screen = getScreenSize();
    var nodes = findExternalNodes(idEndsWith(idSuffix));
    for (var i = 0; i < nodes.length; i++) {
        var b = getBoundsSafe(nodes[i]);
        if (!b || b.width() <= 4 || b.height() < minH) {
            continue;
        }
        var cx = b.centerX();
        var cy = b.centerY();
        if (cx >= 0 && cx <= screen.w && cy >= 0 && cy <= screen.h) {
            return nodes[i];
        }
    }
    return null;
}

function dockConsoleTopLeft(screen) {
    try {
        if (typeof console.setSize === "function" && typeof console.setPosition === "function") {
            var w = Math.round((screen ? screen.w : DEFAULT_SCREEN_W) * 0.56);
            var h = Math.round((screen ? screen.h : DEFAULT_SCREEN_H) * 0.22);
            var topY = Math.round((screen ? screen.h : DEFAULT_SCREEN_H) * 0.04);
            console.setSize(w, h);
            console.setPosition(0, topY);
        }
    } catch (e) {
        // 部分 AutoX.js 版本不支持动态调整控制台尺寸/位置，忽略并保持手动拖至左上角提示
    }
}

function tapPointHuman(x, y) {
    var dur = HUMAN_PRESS_MIN_MS + Math.floor(Math.random() * (HUMAN_PRESS_MAX_MS - HUMAN_PRESS_MIN_MS + 1));
    try {
        if (typeof press === "function" && press(x, y, dur)) {
            return true;
        }
    } catch (e) {
        // 降级到 click()
    }
    try {
        return click(x, y);
    } catch (e) {
        return false;
    }
}

function pickBestLowerNode(nodes, minY) {
    if (!nodes || nodes.length === 0) {
        return null;
    }
    var screen = getScreenSize();
    var best = null;
    var bestY = -1;
    for (var i = 0; i < nodes.length; i++) {
        var node = nodes[i];
        var rect = getBoundsSafe(node);
        if (!rect || rect.width() <= 0 || rect.height() <= 0) {
            continue;
        }
        var cx = rect.centerX();
        var cy = rect.centerY();
        if (cx < 0 || cx > screen.w || cy < 0 || cy > screen.h) {
            continue;
        }
        if (minY > 0 && cy < minY) {
            continue;
        }
        if (cy >= bestY) {
            bestY = cy;
            best = node;
        }
    }
    return best;
}

function findMatchedKeyword(keywords, rejectNegative, maxLabelLen) {
    var limit = typeof maxLabelLen === "number" && maxLabelLen > 0 ? maxLabelLen : 0;
    for (var i = 0; i < keywords.length; i++) {
        var kw = keywords[i];
        var nodes = findExternalNodes(textContains(kw)).concat(findExternalNodes(descContains(kw)));
        for (var j = 0; j < nodes.length; j++) {
            var label = getNodeLabel(nodes[j]);
            if (limit > 0 && label && label.length > limit) {
                continue;
            }
            if (rejectNegative && isNegativeContextText(label)) {
                continue;
            }
            return kw;
        }
    }
    return null;
}

function getNodeLabel(node) {
    if (!node) {
        return "";
    }
    try {
        var t = node.text();
        if (t != null && String(t).trim() !== "") {
            return String(t).trim();
        }
        var d = node.desc();
        if (d != null && String(d).trim() !== "") {
            return String(d).trim();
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

function hasValidOnScreenBounds(node, screenW, screenH) {
    var b = getBoundsSafe(node);
    if (!b || b.width() <= 0 || b.height() <= 0) {
        return false;
    }
    var cx = b.centerX();
    var cy = b.centerY();
    return cx >= 0 && cx <= screenW && cy >= 0 && cy <= screenH;
}

/**
 * 向上查找紧凑的可点击父容器（最多 maxDepth 层，避免误点占满整屏的根布局）
 */
function findClickableAncestor(node, maxDepth, screenH) {
    var cur = node;
    var limitHeight = Math.round(screenH * 0.45);
    for (var depth = 0; depth <= maxDepth && cur; depth++) {
        try {
            if (cur.clickable()) {
                var b = cur.bounds();
                if (!b || b.height() <= limitHeight) {
                    return cur;
                }
                return null;
            }
            cur = cur.parent();
        } catch (e) {
            return null;
        }
    }
    return null;
}

/**
 * 三级点击策略的前两级：
 * Tier (a): 控件本身或紧凑可点击父容器直接 .click()
 * Tier (b): 控件 bounds() 中心坐标 + ±CLICK_JITTER_PX 随机微抖动（严格钳制在屏幕与控件范围内）
 * 成功返回 "widget" | "bounds"，失败返回 null（交由调用方决定是否允许触发 Tier (c) 比例兜底）
 */
function clickWidgetSmart(node) {
    if (!node) {
        return null;
    }
    var screen = getScreenSize();

    // Tier (a): 可点击控件或其紧凑可点击父节点
    var clickableTarget = findClickableAncestor(node, 4, screen.h);
    if (clickableTarget) {
        try {
            if (clickableTarget.click()) {
                return "widget";
            }
        } catch (e) {
            // 降级到 Tier (b) bounds 中心点击
        }
    }

    // Tier (b): bounds 中心点 + 安全微抖动 + 拟人短按压点击
    var rect = getBoundsSafe(node);
    if (rect && rect.width() > 0 && rect.height() > 0) {
        var cx = rect.centerX();
        var cy = rect.centerY();
        if (cx >= 0 && cx <= screen.w && cy >= 0 && cy <= screen.h) {
            var jittered = applyClickJitter(cx, cy, CLICK_JITTER_PX, screen.w, screen.h, rect, Math.random);
            if (tapPointHuman(jittered.x, jittered.y)) {
                return "bounds";
            }
        }
    }
    return null;
}

/**
 * Tier (c): 等比/覆盖坐标点击（加安全微抖动，仅在明确阶段且控件缺失时调用）
 */
function clickFallbackPoint(point) {
    if (!point) {
        return false;
    }
    var screen = getScreenSize();
    var jittered = applyClickJitter(point.x, point.y, CLICK_JITTER_PX, screen.w, screen.h, null, Math.random);
    return tapPointHuman(jittered.x, jittered.y);
}

function getScreenSize() {
    var w = 0;
    var h = 0;
    try {
        w = device.width || 0;
        h = device.height || 0;
    } catch (e) {
        w = 0;
        h = 0;
    }
    return {
        w: w > 0 ? w : DEFAULT_SCREEN_W,
        h: h > 0 ? h : DEFAULT_SCREEN_H
    };
}

function getProportionalPoint(overrideX, overrideY, ratioX, ratioY, screenW, screenH) {
    var w = screenW > 0 ? screenW : DEFAULT_SCREEN_W;
    var h = screenH > 0 ? screenH : DEFAULT_SCREEN_H;
    var x = overrideX > 0 ? Math.round(overrideX) : Math.round(w * ratioX);
    var y = overrideY > 0 ? Math.round(overrideY) : Math.round(h * ratioY);
    return {
        x: clampInt(x, 1, w - 2),
        y: clampInt(y, 1, h - 2)
    };
}

function applyClickJitter(x, y, jitterPx, screenW, screenH, boundsRect, randomFn) {
    var w = screenW > 0 ? screenW : DEFAULT_SCREEN_W;
    var h = screenH > 0 ? screenH : DEFAULT_SCREEN_H;
    var j = jitterPx > 0 ? Math.floor(jitterPx) : 0;
    var rnd = typeof randomFn === "function" ? randomFn : Math.random;

    var dx = j > 0 ? (Math.floor(rnd() * (j * 2 + 1)) - j) : 0;
    var dy = j > 0 ? (Math.floor(rnd() * (j * 2 + 1)) - j) : 0;

    var minX = 1;
    var maxX = w - 2;
    var minY = 1;
    var maxY = h - 2;

    if (boundsRect && typeof boundsRect.left === "number" && typeof boundsRect.right === "number") {
        if (boundsRect.right - boundsRect.left > 4) {
            minX = Math.max(minX, boundsRect.left + 2);
            maxX = Math.min(maxX, boundsRect.right - 2);
        }
    }
    if (boundsRect && typeof boundsRect.top === "number" && typeof boundsRect.bottom === "number") {
        if (boundsRect.bottom - boundsRect.top > 4) {
            minY = Math.max(minY, boundsRect.top + 2);
            maxY = Math.min(maxY, boundsRect.bottom - 2);
        }
    }

    if (minX > maxX) {
        minX = 1;
        maxX = w - 2;
    }
    if (minY > maxY) {
        minY = 1;
        maxY = h - 2;
    }

    return {
        x: clampInt(Math.round(x) + dx, minX, maxX),
        y: clampInt(Math.round(y) + dy, minY, maxY)
    };
}

function clampInt(val, minVal, maxVal) {
    if (val < minVal) {
        return minVal;
    }
    if (val > maxVal) {
        return maxVal;
    }
    return val;
}

function paceWithJitter(baseMs, maxExtraMs) {
    var extra = maxExtraMs > 0 ? Math.floor(Math.random() * (maxExtraMs + 1)) : 0;
    return baseMs + extra;
}

// ==================== 调试诊断摘要 ====================

function dumpPageDiagnostics(stageTitle, primaryNode) {
    var screen = getScreenSize();
    var pkg = getCurrentPackageSafe();
    console.log("-------- [调试诊断] " + stageTitle + " --------");
    console.log("当前包名: " + (pkg || "未知") + " | 分辨率: " + screen.w + "x" + screen.h);

    if (primaryNode) {
        var pb = getBoundsSafe(primaryNode);
        var pCenter = pb ? ("(" + pb.centerX() + "," + pb.centerY() + ")") : "无bounds";
        var pClick = false;
        try {
            pClick = Boolean(primaryNode.clickable());
        } catch (e) {
            pClick = false;
        }
        console.log("命中主目标控件: [" + getNodeLabel(primaryNode) + "] clickable=" + pClick + " center=" + pCenter);
    } else {
        console.log("命中主目标控件: 无（当前未直接匹配到主按钮节点）");
    }

    var bottomMinY = Math.round(screen.h * 0.45);
    var allNodes = findExternalNodes(boundsInside(0, bottomMinY, screen.w, screen.h));
    var printed = 0;
    var seenKeys = {};

    console.log("屏幕下半区可见动作/文本控件摘要（最多 15 条）：");
    for (var i = 0; i < allNodes.length && printed < 15; i++) {
        var n = allNodes[i];
        var label = getNodeLabel(n);
        if (!label) {
            continue;
        }
        var shortLabel = label.length > 24 ? (label.substring(0, 24) + "...") : label;
        var b = getBoundsSafe(n);
        if (!b || b.width() <= 0 || b.height() <= 0) {
            continue;
        }
        var cls = "";
        var clickable = false;
        try {
            cls = String(n.className() || "");
            clickable = Boolean(n.clickable());
        } catch (e) {
            cls = "";
        }
        var shortCls = cls.indexOf(".") !== -1 ? cls.substring(cls.lastIndexOf(".") + 1) : cls;
        var dedupKey = shortLabel + "|" + b.centerX() + "|" + b.centerY();
        if (seenKeys[dedupKey]) {
            continue;
        }
        seenKeys[dedupKey] = true;
        console.log("  [" + shortLabel + "] " + shortCls + " clickable=" + clickable +
            " center=(" + b.centerX() + "," + b.centerY() + ")");
        printed++;
    }
    if (printed === 0) {
        console.log("  （未读取到屏幕下半区带文案的外部控件，请检查无障碍权限或使用指针位置校准兜底坐标）");
    }
    console.log("------------------------------------------");
}

// ==================== 时间输入、MTOP 校时与精准倒计时 ====================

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
            "请输入大麦开抢时间（如 05-20 12:00 或 05-20 12:00:00）；输入 now 或留空直接点确定可立即开始",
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
            alert("时间格式无效！请输入如 05-20 12:00、05-20 12:00:00，或输入 now / 留空立即开始。");
            continue;
        }
        return trimmed;
    }
    return null;
}

function isValidSellTimeFormat(str) {
    return /^(\d{4}-)?\d{1,2}-\d{1,2}\s+\d{1,2}:\d{1,2}(:\d{1,2})?$/.test(String(str).trim());
}

/**
 * 解析北京时间（UTC+8）开抢时间戳，完整校验日历合法性并支持跨年（如 12 月抢次年 1 月场次）
 */
function parseSellTimestamp(inputTime, nowTimestamp) {
    if (inputTime == null) {
        return NaN;
    }
    var trimmed = String(inputTime).trim();
    if (!isValidSellTimeFormat(trimmed)) {
        return NaN;
    }
    var parts = trimmed.split(/\s+/);
    if (parts.length < 2) {
        return NaN;
    }
    var dateParts = parts[0].split("-");
    var timeParts = parts[1].split(":");
    var nowMs = typeof nowTimestamp === "number" && !isNaN(nowTimestamp) ? nowTimestamp : Date.now();
    var beijingNow = new Date(nowMs + BEIJING_OFFSET_MS);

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
        year = beijingNow.getUTCFullYear();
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

    var target = buildBeijingUtcMs(year, month, day, hour, minute, second);
    if (isNaN(target)) {
        return NaN;
    }

    // 未显式指定年份且目标时间远早于当前时间（>180天，如 12 月购次年 1 月场次），自动顺延至下一年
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

/**
 * 同步大麦服务器与本机时钟偏差（serverTime - localTime），取最低 RTT 样本，失败自动降级
 */
function syncServerTimeOffset(attempts, fallbackOffset) {
    var sampleCount = attempts > 0 ? attempts : 3;
    var defaultOffset = typeof fallbackOffset === "number" && !isNaN(fallbackOffset) ? fallbackOffset : 0;
    var bestOffset = null;
    var bestRtt = Infinity;

    for (var i = 0; i < sampleCount; i++) {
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
        if (i < sampleCount - 1) {
            sleep(150);
        }
    }

    if (bestOffset !== null) {
        console.log("大麦 MTOP 校时成功，时钟偏差：" + bestOffset + "ms（最低 RTT：" + bestRtt + "ms）");
        return bestOffset;
    }
    console.warn("大麦 MTOP 校时失败，已降级使用" + (defaultOffset === 0 ? "本机时钟" : "上次校准偏差(" + defaultOffset + "ms)"));
    return defaultOffset;
}

/**
 * 获取大麦 MTOP 服务器时间戳（毫秒），异常或网络不可用时返回 null
 */
function getDamaiTimestamp() {
    try {
        var res = http.get("https://mtop.damai.cn/gw/mtop.common.getTimestamp/", {
            headers: {
                "Host": "mtop.damai.cn",
                "Content-Type": "application/json;charset=utf-8",
                "Accept": "*/*",
                "User-Agent": "floattime/1.1.1 (iPhone; iOS 15.6; Scale/3.00)",
                "Accept-Language": "zh-Hans-CN;q=1, en-CN;q=0.9",
                "Accept-Encoding": "gzip, deflate, br",
                "Connection": "keep-alive"
            }
        });
        if (!res || res.statusCode !== 200 || !res.body) {
            return null;
        }
        var parsed = JSON.parse(res.body.string());
        if (parsed && parsed.data && parsed.data.t != null) {
            var serverTs = Number(parsed.data.t);
            if (!isNaN(serverTs) && serverTs > 0) {
                return serverTs;
            }
        }
    } catch (e) {
        console.warn("获取大麦服务器时间失败：" + (e && e.message ? e.message : e));
    }
    return null;
}

/**
 * 动态休眠倒计时至触发时刻，开抢前约 5 秒重校一次服务器时钟偏差
 */
function waitUntilStart(startTimestamp, initialOffset) {
    var timeOffset = initialOffset;
    var initialRemaining = startTimestamp - (Date.now() + timeOffset);
    var resynced = initialRemaining <= 8000;
    var lastLogAt = 0;

    while (isRunning) {
        var nowTs = Date.now() + timeOffset;
        var remaining = startTimestamp - nowTs;
        if (remaining <= 0) {
            break;
        }
        if (!resynced && remaining <= 5000) {
            resynced = true;
            timeOffset = syncServerTimeOffset(2, timeOffset);
            continue;
        }
        if (remaining > 60000) {
            if (Date.now() - lastLogAt >= 30000) {
                lastLogAt = Date.now();
                console.log("距离开抢还剩约 " + Math.ceil(remaining / 1000) + " 秒...");
            }
            sleep(5000);
        } else if (remaining > 10000) {
            if (Date.now() - lastLogAt >= 10000) {
                lastLogAt = Date.now();
                console.log("距离开抢还剩约 " + Math.ceil(remaining / 1000) + " 秒...");
            }
            sleep(1000);
        } else if (remaining > 2000) {
            sleep(200);
        } else if (remaining > 200) {
            sleep(40);
        } else if (remaining > 20) {
            sleep(10);
        } else {
            sleep(2);
        }
    }
    return timeOffset;
}

/**
 * 格式化 UTC+8 北京时间（跨日/跨月/跨年无溢出）
 */
function convertToTime(timestamp) {
    var ts = Number(timestamp);
    if (isNaN(ts)) {
        return "";
    }
    var beijingDate = new Date(ts + BEIJING_OFFSET_MS);
    var year = beijingDate.getUTCFullYear();
    var month = padZero(beijingDate.getUTCMonth() + 1, 2);
    var day = padZero(beijingDate.getUTCDate(), 2);
    var hours = padZero(beijingDate.getUTCHours(), 2);
    var minutes = padZero(beijingDate.getUTCMinutes(), 2);
    var seconds = padZero(beijingDate.getUTCSeconds(), 2);
    var milliseconds = padZero(beijingDate.getUTCMilliseconds(), 3);
    return year + "-" + month + "-" + day + " " + hours + ":" + minutes + ":" + seconds + "." + milliseconds;
}

function padZero(value, width) {
    var str = String(value);
    while (str.length < width) {
        str = "0" + str;
    }
    return str;
}

function splitNonEmpty(str) {
    if (str == null) {
        return [];
    }
    var parts = String(str).split(/[,，]/);
    var result = [];
    for (var i = 0; i < parts.length; i++) {
        var item = parts[i].trim();
        if (item.length > 0 && result.indexOf(item) === -1) {
            result.push(item);
        }
    }
    return result;
}

function getCurrentPackageSafe() {
    try {
        return currentPackage() || "";
    } catch (e) {
        return "";
    }
}

// ==================== 锁单提醒、Webhook 与资源清理 ====================

function notifyPaymentReached(reason) {
    vibrateSafe(1200);
    if (webHookNoticeUrl && String(webHookNoticeUrl).trim().length > 0) {
        sendWebhookNotice("【大麦抢票成功锁单】已进入支付流程(" + reason + ")，请尽快在手机上完成付款！");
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

function buildWebhookPayload(url, content) {
    var lowerUrl = String(url || "").toLowerCase();
    if (lowerUrl.indexOf("qyapi.weixin.qq.com") !== -1 || lowerUrl.indexOf("oapi.dingtalk.com") !== -1) {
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

function sendWebhookNotice(content) {
    var url = String(webHookNoticeUrl || "").trim();
    if (!url) {
        return;
    }
    try {
        var payload = buildWebhookPayload(url, content);
        var res = http.postJson(url, payload, {
            headers: {
                "Content-Type": "application/json",
                "Accept": "application/json"
            }
        });
        var bodyText = res && res.body ? res.body.string() : "无响应";
        console.log("Webhook 推送完成：" + bodyText);
    } catch (e) {
        console.warn("Webhook 推送失败：" + (e && e.message ? e.message : e));
    }
}

function vibrateSafe(ms) {
    try {
        device.vibrate(ms || 800);
    } catch (e) {
        // 忽略无震动权限或模拟器异常
    }
}

function ringingBell(durationMs, stopPredicate) {
    var playDuration = durationMs > 0 ? durationMs : RING_DURATION_MS;
    var mp = null;
    try {
        var uri = android.media.RingtoneManager.getDefaultUri(android.media.RingtoneManager.TYPE_RINGTONE);
        if (!uri) {
            uri = android.media.RingtoneManager.getDefaultUri(android.media.RingtoneManager.TYPE_NOTIFICATION);
        }
        if (!uri) {
            vibrateSafe(1000);
            return;
        }
        mp = new android.media.MediaPlayer();
        activeMediaPlayers.push(mp);
        mp.setDataSource(context, uri);
        mp.setLooping(true);
        mp.prepare();
        console.log("正在播放铃声提醒...");
        mp.start();

        var deadline = Date.now() + playDuration;
        while (isRunning && Date.now() < deadline) {
            if (typeof stopPredicate === "function") {
                try {
                    if (stopPredicate()) {
                        break;
                    }
                } catch (pe) {
                    // ignore
                }
            }
            sleep(200);
        }
    } catch (e) {
        console.warn("响铃提醒播放失败，已降级为震动提示：" + (e && e.message ? e.message : e));
        vibrateSafe(1000);
    } finally {
        releaseSingleMediaPlayer(mp);
    }
}

function releaseSingleMediaPlayer(mp) {
    if (!mp) {
        return;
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
    var idx = activeMediaPlayers.indexOf(mp);
    if (idx !== -1) {
        activeMediaPlayers.splice(idx, 1);
    }
}

function stopAllMediaPlayers() {
    while (activeMediaPlayers.length > 0) {
        var mp = activeMediaPlayers.pop();
        releaseSingleMediaPlayer(mp);
    }
}

function cleanupAll() {
    isRunning = false;
    stopAllMediaPlayers();
    try {
        threads.shutDownAll();
    } catch (e) {
        // ignore
    }
}
