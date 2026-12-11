Feature: Get Accounts

  Scenario Outline: A logged in customer sees their accounts
    Given I am logged in as "<customer>"
    When I send a GET request to "accounts"
    Then the response status code should be 200
    And the response body should contain "<customer>"

    Examples:
      | customer |
      | Alex     |
      | Sam      |
      | Jo       |

  Scenario: Accounts cannot be seen without logging in
    Given I am not logged in
    When I send a GET request to "accounts"
    Then the response status code should be 401
    And the error code should be "UNAUTHENTICATED"
