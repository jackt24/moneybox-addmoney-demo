Feature: Health check

  Scenario: The API is up
    When I send a GET request to "health"
    Then the response status code should be 200
    And the response body should contain "ok"
