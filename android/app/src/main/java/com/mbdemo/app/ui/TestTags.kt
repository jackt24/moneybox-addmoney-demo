package com.mbdemo.app.ui

/**
 * Stable ids for automation. With testTagsAsResourceId enabled (see MainActivity), each tag shows up
 * as an Android resource-id exactly as written here, e.g. resource-id="home_add_money", with no
 * "<package>:id/" prefix. Appium's plain id strategy adds the app package to the id and finds nothing,
 * so match the resource-id itself:
 *   WebdriverIO:  $('android=new UiSelector().resourceId("home_add_money")')
 *   Java client:  AppiumBy.androidUIAutomator("new UiSelector().resourceId(\"home_add_money\")")
 *
 * A clickable element (button, card, list row) merges its children into one node, so only the
 * element itself is tagged: read the label from its text. Change a tag here and the matching
 * locator in the Appium tests must change too.
 */
object TestTags {
    // Login
    const val LOGIN_SCREEN = "login_screen"
    const val LOGIN_TITLE = "login_title"
    const val LOGIN_SUBTITLE = "login_subtitle"
    const val LOGIN_EMAIL = "login_email"
    const val LOGIN_PASSWORD = "login_password"
    const val LOGIN_SUBMIT = "login_submit"
    const val LOGIN_ERROR = "login_error"
    const val LOGIN_TEST_ACCOUNTS_LABEL = "login_test_accounts_label"
    fun loginTestAccount(name: String) = "login_test_account_$name"

    // Home
    const val HOME_SCREEN = "home_screen"
    const val HOME_TITLE = "home_title"
    const val HOME_ENV_BADGE = "home_env_badge"
    const val HOME_SIGN_OUT = "home_sign_out"
    const val HOME_LOADING = "home_loading"
    const val HOME_LIST = "home_list"
    const val HOME_TOTAL_VALUE_LABEL = "home_total_value_label"
    const val HOME_TOTAL_VALUE = "home_total_value"
    const val HOME_PROCESSING_PILL = "home_processing_pill"
    const val HOME_ADD_MONEY = "home_add_money"
    const val HOME_UPCOMING_COLLECTION_LABEL = "home_upcoming_collection_label"
    const val HOME_UPCOMING_COLLECTION = "home_upcoming_collection"
    const val HOME_ACCOUNTS_HEADER = "home_accounts_header"
    const val HOME_ACTIVITY_HEADER = "home_activity_header"
    const val HOME_ERROR = "home_error"
    const val HOME_RETRY = "home_retry"
    const val HOME_MESSAGE = "home_message"
    fun homeAccountCard(id: String) = "home_account_$id"
    fun homeAccountName(id: String) = "home_account_${id}_name"
    fun homeAccountBalance(id: String) = "home_account_${id}_balance"
    fun homeAccountCash(id: String) = "home_account_${id}_cash"
    fun homeAccountInvestment(id: String) = "home_account_${id}_investment"
    fun homeAccountProcessing(id: String) = "home_account_${id}_processing"
    fun homeActivity(index: Int) = "home_activity_$index"
    fun homeActivityDescription(index: Int) = "home_activity_${index}_description"
    fun homeActivityMethod(index: Int) = "home_activity_${index}_method"
    fun homeActivityStatus(index: Int) = "home_activity_${index}_status"

    // Add money: entry
    const val ADD_MONEY_SCREEN = "add_money_screen"
    const val ADD_MONEY_TITLE = "add_money_title"
    const val ADD_MONEY_CLOSE = "add_money_close"
    const val ADD_MONEY_LOADING = "add_money_loading"
    const val ADD_MONEY_LOAD_ERROR = "add_money_load_error"
    const val ADD_MONEY_LOAD_RETRY = "add_money_load_retry"
    const val ADD_MONEY_AMOUNT = "add_money_amount"
    const val ADD_MONEY_HINT = "add_money_hint"
    const val ADD_MONEY_ACCOUNT_LABEL = "add_money_account_label"
    const val ADD_MONEY_ACCOUNT_SELECTOR = "add_money_account_selector"
    const val ADD_MONEY_DESTINATION_LABEL = "add_money_destination_label"
    const val ADD_MONEY_DESTINATION_SELECTOR = "add_money_destination_selector"
    const val ADD_MONEY_DESTINATION_HELP = "add_money_destination_help"
    const val ADD_MONEY_ERROR = "add_money_error"
    const val ADD_MONEY_CONTINUE = "add_money_continue"
    const val KEYPAD = "keypad"
    fun keypadKey(key: Char) = "keypad_" + when (key) {
        '.' -> "dot"
        else -> key.toString()
    }
    const val KEYPAD_BACKSPACE = "keypad_backspace"

    // Add money: sheets. Options expose selected="true" on the chosen row.
    const val ACCOUNT_SHEET = "account_sheet"
    const val ACCOUNT_SHEET_TITLE = "account_sheet_title"
    fun accountOption(id: String) = "account_option_$id"
    const val DESTINATION_SHEET = "destination_sheet"
    const val DESTINATION_SHEET_TITLE = "destination_sheet_title"
    const val DESTINATION_INVESTMENT = "destination_option_investment"
    const val DESTINATION_CASH = "destination_option_cash"
    const val METHOD_SHEET = "method_sheet"
    const val METHOD_SHEET_TITLE = "method_sheet_title"
    const val METHOD_SUMMARY = "method_summary"
    const val METHOD_IBT = "method_option_ibt"
    const val METHOD_COLLECTION = "method_option_collection"

    // Add money: bank journey. Busy screens (REDIRECT_SCREEN, AWAITING_BANK while waiting) tag their
    // text with busyTitle(screen) and busyMessage(screen), e.g. "redirect_screen_title".
    const val REDIRECT_SCREEN = "redirect_screen"
    const val AWAITING_BANK = "awaiting_bank"
    const val AWAITING_TITLE = "awaiting_title"
    const val AWAITING_NOTE = "awaiting_note"
    const val AWAITING_OPEN_BANK = "awaiting_open_bank"
    const val AWAITING_CHECK_AGAIN = "awaiting_check_again"
    const val AWAITING_CANCEL = "awaiting_cancel"
    const val RESULT_PANEL = "result_panel"
    const val RESULT_ICON = "result_icon"
    const val RESULT_TITLE = "result_title"
    const val RESULT_MESSAGE = "result_message"
    const val RESULT_RETRY = "result_retry"
    const val RESULT_CLOSE = "result_close"
    fun busyTitle(screen: String) = "${screen}_title"
    fun busyMessage(screen: String) = "${screen}_message"
}
