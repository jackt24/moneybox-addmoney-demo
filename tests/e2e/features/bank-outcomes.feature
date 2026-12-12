@regression @bank
Feature: When the bank doesn't approve the payment
  If the customer declines or cancels at their bank, no money moves and the app says so clearly.

  Background:
    Given alex has signed in

  Scenario: The bank declines the payment
    When they add £200 to their "Lifetime ISA" by instant bank transfer
    And they reject the payment at their bank
    Then they see "Payment declined"
    And they are offered "Try again"
    When they close Add money
    Then the "Lifetime ISA" still shows cash of £2,800.00

  Scenario: The customer cancels at their bank
    When they add £200 to their "Lifetime ISA" by instant bank transfer
    And they cancel the payment at their bank
    Then they see "Payment cancelled"
    When they close Add money
    Then the "Lifetime ISA" still shows cash of £2,800.00
