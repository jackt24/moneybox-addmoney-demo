package com.mbdemo.app.ui

/**
 * Stable ids for automation. With testTagsAsResourceId enabled (see MainActivity), each tag shows up
 * as an Android resource-id, so Appium can find elements with:
 *   driver.findElement(AppiumBy.id("home_add_money"))      // UiAutomator2
 * Change a tag here and the matching locator in tests/e2e must change too.
 */
object TestTags {
    // Login
    const val LOGIN_EMAIL = "login_email"
    const val LOGIN_PASSWORD = "login_password"
    const val LOGIN_SUBMIT = "login_submit"
    const val LOGIN_ERROR = "login_error"
    fun loginTestAccount(name: String) = "login_test_account_$name"

    // Home
    const val HOME_ENV_BADGE = "home_env_badge"
    const val HOME_SIGN_OUT = "home_sign_out"
    const val HOME_TOTAL_VALUE = "home_total_value"
    const val HOME_PROCESSING_PILL = "home_processing_pill"
    const val HOME_ADD_MONEY = "home_add_money"
    const val HOME_UPCOMING_COLLECTION = "home_upcoming_collection"
    const val HOME_ERROR = "home_error"
    const val HOME_RETRY = "home_retry"
    const val HOME_MESSAGE = "home_message"
    fun homeAccountCard(id: String) = "home_account_$id"
    fun homeAccountBalance(id: String) = "home_account_${id}_balance"
    fun homeAccountCash(id: String) = "home_account_${id}_cash"
    fun homeAccountInvestment(id: String) = "home_account_${id}_investment"
    fun homeAccountProcessing(id: String) = "home_account_${id}_processing"
    fun homeActivity(index: Int) = "home_activity_$index"

    // Add money: entry
    const val ADD_MONEY_CLOSE = "add_money_close"
    const val ADD_MONEY_AMOUNT = "add_money_amount"
    const val ADD_MONEY_HINT = "add_money_hint"
    const val ADD_MONEY_ACCOUNT_SELECTOR = "add_money_account_selector"
    const val ADD_MONEY_DESTINATION_SELECTOR = "add_money_destination_selector"
    const val ADD_MONEY_DESTINATION_HELP = "add_money_destination_help"
    const val ADD_MONEY_ERROR = "add_money_error"
    const val ADD_MONEY_CONTINUE = "add_money_continue"
    fun keypadKey(key: Char) = "keypad_" + when (key) {
        '.' -> "dot"
        else -> key.toString()
    }
    const val KEYPAD_BACKSPACE = "keypad_backspace"

    // Add money: sheets
    const val ACCOUNT_SHEET = "account_sheet"
    fun accountOption(id: String) = "account_option_$id"
    const val DESTINATION_SHEET = "destination_sheet"
    const val DESTINATION_INVESTMENT = "destination_option_investment"
    const val DESTINATION_CASH = "destination_option_cash"
    const val METHOD_SHEET = "method_sheet"
    const val METHOD_IBT = "method_option_ibt"
    const val METHOD_COLLECTION = "method_option_collection"

    // Add money: bank journey
    const val REDIRECT_SCREEN = "redirect_screen"
    const val AWAITING_BANK = "awaiting_bank"
    const val AWAITING_OPEN_BANK = "awaiting_open_bank"
    const val AWAITING_CHECK_AGAIN = "awaiting_check_again"
    const val AWAITING_CANCEL = "awaiting_cancel"
    const val RESULT_PANEL = "result_panel"
    const val RESULT_TITLE = "result_title"
    const val RESULT_MESSAGE = "result_message"
    const val RESULT_RETRY = "result_retry"
    const val RESULT_CLOSE = "result_close"
}
