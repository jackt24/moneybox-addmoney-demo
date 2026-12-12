@regression
Feature: Who can pay instantly, and how much
  Instant bank transfer is only offered to eligible customers, and it never lets a customer go over
  their ISA allowance.

  @weekly-collection
  Scenario: A customer who isn't eligible can't pay instantly, but weekly collection still works
    Given sam has signed in
    And their upcoming collection is £25.00
    When they add £50 to their "Lifetime ISA"
    Then "Deposit instantly" is not available
    When they choose to add it to their next collection
    Then their upcoming collection is £75.00

  @allowance
  Scenario: A deposit over the ISA allowance is stopped before payment
    Given jo has signed in
    When they enter £200 for their "Stocks & Shares ISA"
    Then they see the message "You can add up to £100.00 to this account this tax year"
