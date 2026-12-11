Feature: Deposits
  Amounts are in pence: 20000 = £200.00

  Scenario: Start an instant bank transfer
    Given I am logged in as "Alex"
    When I start a deposit of 20000 pence to "lisa" by "IBT"
    Then the response status code should be 201
    And the deposit status should be "AWAITING_AUTH"

  Scenario: Add money to the Weekly Collection
    Given I am logged in as "Alex"
    When I start a deposit of 2500 pence to "lisa" by "COLLECTION"
    Then the response status code should be 201
    And the deposit status should be "SCHEDULED"

  Scenario: Sending the same deposit twice only creates one deposit
    Given I am logged in as "Alex"
    And I start a deposit of 20000 pence to "ss-isa" by "IBT"
    When I send the same deposit request again
    Then the response status code should be 200
    And the deposit id should be the same

  Scenario: A deposit needs an Idempotency-Key
    Given I am logged in as "Alex"
    When I start a deposit without an Idempotency-Key
    Then the response status code should be 400
    And the error code should be "IDEMPOTENCY_KEY_REQUIRED"

  Scenario Outline: Deposits that break the rules are refused: <code>
    Given I am logged in as "<customer>"
    When I start a deposit of <amount> pence to "<account>" by "IBT" with destination "<destination>"
    Then the response status code should be <status>
    And the error code should be "<code>"

    Examples:
      | customer | account         | amount | destination | status | code                    |
      | Alex     | lisa            | 50     |             | 422    | AMOUNT_TOO_LOW          |
      | Sam      | lisa            | 20000  |             | 403    | USER_NOT_ELIGIBLE       |
      | Jo       | ss-isa          | 20000  |             | 422    | ISA_LIMIT_EXCEEDED      |
      | Alex     | lisa            | 400000 |             | 422    | LISA_LIMIT_EXCEEDED     |
      | Alex     | lisa            | 20000  | INVESTMENT  | 422    | DESTINATION_NOT_ALLOWED |
      | Alex     | no-such-account | 20000  |             | 404    | ACCOUNT_NOT_FOUND       |

  Scenario: Cancel a deposit that is waiting at the bank
    Given I am logged in as "Alex"
    And I start a deposit of 20000 pence to "lisa" by "IBT"
    When I cancel the deposit
    Then the response status code should be 200
    And the deposit status should be "ABANDONED"

  Scenario: A deposit that does not exist is not found
    Given I am logged in as "Alex"
    When I send a GET request to "deposits/dep_000000000000000000000000"
    Then the response status code should be 404
    And the error code should be "DEPOSIT_NOT_FOUND"
