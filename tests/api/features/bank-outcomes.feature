Feature: Bank outcomes
  After starting an instant bank transfer the customer approves, rejects or cancels it at their bank (Mock Plaid)

  Background:
    Given I am logged in as "Alex"
    And I start a deposit of 20000 pence to "lisa" by "IBT"

  Scenario: Approved at the bank, then the money clears
    When I approve the payment at my bank
    And I check the deposit
    Then the deposit status should be "PROCESSING"
    When the deposit is settled
    Then the response status code should be 200
    And the deposit status should be "CLEARED"

  Scenario: Rejected at the bank
    When I reject the payment at my bank
    And I check the deposit
    Then the deposit status should be "REJECTED"

  Scenario: Cancelled at the bank
    When I cancel the payment at my bank
    And I check the deposit
    Then the deposit status should be "ABANDONED"

  Scenario: A webhook with a bad signature is refused
    When the provider sends a webhook with a bad signature
    Then the response status code should be 401
    And the error code should be "INVALID_SIGNATURE"
