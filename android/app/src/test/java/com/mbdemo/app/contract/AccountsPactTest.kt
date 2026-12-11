package com.mbdemo.app.contract
import au.com.dius.pact.consumer.dsl.LambdaDsl.newJsonBody
import au.com.dius.pact.consumer.dsl.PactDslWithProvider
import au.com.dius.pact.consumer.junit.PactProviderRule
import au.com.dius.pact.consumer.junit.PactVerification
import au.com.dius.pact.core.model.RequestResponsePact
import au.com.dius.pact.core.model.annotations.Pact
import com.mbdemo.app.data.AccountType
import com.mbdemo.app.data.MbDemoApi
import kotlinx.coroutines.runBlocking
import kotlinx.serialization.json.Json
import okhttp3.MediaType.Companion.toMediaType
import okhttp3.OkHttpClient
import org.junit.Assert.assertEquals
import org.junit.Assert.assertTrue
import org.junit.Rule
import org.junit.Test
import retrofit2.Retrofit
import retrofit2.converter.kotlinx.serialization.asConverterFactory

// Written by hand by the repo owner (jackt24), following
// docs/guides/pact-get-accounts.pdf: the first contract in this repo.
// The other endpoints' contracts (DepositsPactTest) were added afterwards
// with Claude Code, using this test as the pattern.
/**
 * Consumer contract test: what the MB-Demo app needs from GET /accounts.
 *
 * Pact starts a mock "mbdemo-api" on a random port that answers exactly as described in
 * [accountsPact]. We point the app's real Retrofit client ([MbDemoApi]) at it and check the app can
 * use the answer. When the test passes, Pact writes the contract to <repo>/pacts/mbdemo-app-mbdemoapi.json,
 * and the backend later proves it really behaves like this (provider verification).
 */
class AccountsPactTest {
    @get:Rule
    val provider = PactProviderRule("mbdemo-api", this)
    @Pact(consumer = "mbdemo-app")
    fun accountsPact(builder: PactDslWithProvider): RequestResponsePact = builder
// Provider state: the backend sets this data up before replaying the request.
        .given("alex has a Lifetime ISA and a Stocks & Shares ISA")
        .uponReceiving("a request for alex's accounts")
        .path("/accounts")
        .method("GET")
// Any bearer token: the real one can't be known in advance.
        .matchHeader("Authorization", "Bearer .+", "Bearer test-token")
        .willRespondWith()
        .status(200)
        .body(
// Only the fields the app reads. Matchers check the TYPE (a string, a whole number...),
// and the example values are what the mock server sends back to the app.
            newJsonBody { root ->
                root.`object`("user") { user ->
                    user.stringType("uid", "user-alex")
                    user.stringType("email", "alex@mbdemo.test")
                    user.stringType("firstName", "Alex")
                    user.booleanType("ibtEligible", true)
                }
                root.integerType("totalValuePence", 807_280)
                root.integerType("processingTotalPence", 0)
                root.integerType("upcomingCollectionPence", 0)
                root.minArrayLike("accounts", 1) { account ->
                    account.stringType("id", "ss-isa")
                    account.stringMatcher("type", "LISA|SS_ISA", "SS_ISA")
                    account.stringType("name", "Stocks & Shares ISA")
                    account.integerType("cashBalancePence", 100_000)
                    account.integerType("investmentBalancePence", 427_280)
                    account.integerType("balancePence", 527_280)
                    account.integerType("processingPence", 0)
                    account.integerType("maxDepositPence", 1_700_000)
                }
            }.build(),
        )
        .toPact()

    @Test
    @PactVerification(fragment = "accountsPact")
    fun `the app can read alex's accounts`() = runBlocking {
        val overview = api(provider.url).overview()
        assertEquals("Alex", overview.user.firstName)
        assertTrue(overview.user.ibtEligible)
        assertEquals(807_280L, overview.totalValuePence)
        assertEquals(AccountType.SS_ISA, overview.accounts.single().type)
        assertEquals(427_280L, overview.accounts.single().investmentBalancePence)
    }
    /** The app's real API client, with the same JSON settings as AppContainer, pointed at Pact's mock
    server. */
    private fun api(baseUrl: String): MbDemoApi {
        val json = Json {
            ignoreUnknownKeys = true
            explicitNulls = false
        }
        val client = OkHttpClient.Builder()
            .addInterceptor { chain ->
                chain.proceed(chain.request().newBuilder().header("Authorization", "Bearer testtoken").build())
            }
            .build()
        return Retrofit.Builder()
            .baseUrl("$baseUrl/")
            .client(client)
            .addConverterFactory(json.asConverterFactory("application/json".toMediaType()))
            .build()
            .create(MbDemoApi::class.java)
    }
}