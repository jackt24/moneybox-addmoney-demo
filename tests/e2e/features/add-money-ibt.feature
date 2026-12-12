@ibt
Feature: Add money by instant bank transfer
  As a customer with an ISA
  I want to add money straight from my bank
  So that it reaches my account sooner than a weekly collection

  The test plan's four BDD scenarios. Every scenario starts from freshly reset data, so alex's
  Lifetime ISA holds £2,800.00 cash, and the Stocks & Shares ISA holds £1,000.00 cash and £4,272.80
  in investments.

  Background:
    Given alex has signed in

  @smoke
  Scenario: Scenario 1 - £200 to a Lifetime ISA lands in its cash
    When they add £200 to their "Lifetime ISA" by instant bank transfer
    And they approve the payment at their bank
    Then they are back on Home with £200.00 processing on their "Lifetime ISA"
    And once the payment clears, the "Lifetime ISA" shows cash of £3,000.00
    And their latest activity shows "Completed"

  @regression
  Scenario Outline: Scenario <n> - £200 to a Stocks & Shares ISA, destination: <destination>
    When they add £200 to their "Stocks & Shares ISA" choosing "<destination>" by instant bank transfer
    And they approve the payment at their bank
    Then once the payment clears, the "Stocks & Shares ISA" shows cash of <cash> and investments of <investments>

    Examples:
      | n | destination           | cash      | investments |
      | 2 | Available cash        | £1,200.00 | £4,272.80   |
      | 3 | Investment allocation | £1,000.00 | £4,472.80   |
      | 4 | no choice             | £1,200.00 | £4,272.80   |
