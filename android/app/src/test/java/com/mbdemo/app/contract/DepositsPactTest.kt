package com.mbdemo.app.contract

import au.com.dius.pact.consumer.dsl.LambdaDsl.newJsonBody
import au.com.dius.pact.consumer.dsl.LambdaDslObject
import au.com.dius.pact.consumer.dsl.PactDslWithProvider
import au.com.dius.pact.consumer.junit.PactProviderRule
import au.com.dius.pact.consumer.junit.PactVerification
import au.com.dius.pact.core.model.RequestResponsePact
import au.com.dius.pact.core.model.annotations.Pact
import com.mbdemo.app.data.AccountType
import com.mbdemo.app.data.ApiMbDemoRepository
import com.mbdemo.app.data.ApiResult
import com.mbdemo.app.data.CreateDepositRequest
import com.mbdemo.app.data.DepositDto
import com.mbdemo.app.data.DepositStatus
import com.mbdemo.app.data.MbDemoApi
import com.mbdemo.app.data.Method
import kotlinx.coroutines.runBlocking
import kotlinx.serialization.json.Json
import okhttp3.MediaType.Companion.toMediaType
import okhttp3.OkHttpClient
import org.junit.Assert.assertEquals
import org.junit.Assert.assertNotNull
import org.junit.Assert.assertNull
import org.junit.Rule
import org.junit.Test
import retrofit2.Retrofit
import retrofit2.converter.kotlinx.serialization.asConverterFactory

/**
 * Consumer contract tests for the deposit endpoints the app calls:
 * POST /deposits, GET /deposits/{id} and POST /deposits/{id}/cancel.
 *
 * Added after AccountsPactTest (GET /accounts), following the same pattern.
 * The calls go through the app's real repository ([ApiMbDemoRepository]), so
 * the error cases also check that the app can read the API's error envelope
 * and gets the error code it shows the customer.
 *
 * Every interaction is added to the same contract file as GET /accounts:
 * <repo>/pacts/mbdemo-app-mbdemo-api.json.
 */
class DepositsPactTest {

    @get:Rule
    val provider = PactProviderRule("mbdemo-api", this)

    // ------------------------------------------------------------ provider states
    // Each sentence must match a state handler in
    // backend/functions/test/contract/accounts.provider.pact.ts.

    private val alex = "alex has a Lifetime ISA and a Stocks & Shares ISA"
    private val sam = "sam is not eligible for instant bank transfer"
    private val bankDown = "alex is signed in and the bank connection is down"
    private val awaiting = "alex has deposit dep_contract_1 waiting for bank approval"

    // ------------------------------------------------------------ POST /deposits

    @Pact(consumer = "mbdemo-app")
    fun createIbtDeposit(builder: PactDslWithProvider): RequestResponsePact = builder
        .given(alex)
        .uponReceiving("a request to pay £50 into alex's Lifetime ISA by bank transfer")
        .createDepositRequest(LISA_BY_BANK)
        .willRespondWith()
        .status(201)
        .body(depositBody(status = "AWAITING_AUTH", accountType = "LISA", method = "IBT", withAuthUrl = true))
        .toPact()

    @Test
    @PactVerification(fragment = "createIbtDeposit")
    fun `a bank transfer comes back waiting for approval, with the bank's URL`() = runBlocking {
        val deposit = ok(repo().createDeposit(KEY, LISA_BY_BANK))
        assertEquals(DepositStatus.AWAITING_AUTH, deposit.status)
        assertEquals(Method.IBT, deposit.method)
        assertNotNull("the app opens this URL in the bank app", deposit.authUrl)
    }

    @Pact(consumer = "mbdemo-app")
    fun createCollectionDeposit(builder: PactDslWithProvider): RequestResponsePact = builder
        .given(sam)
        .uponReceiving("a request to add £25 to sam's Lifetime ISA in the weekly collection")
        .createDepositRequest(LISA_BY_COLLECTION)
        .willRespondWith()
        .status(201)
        .body(depositBody(status = "SCHEDULED", accountType = "LISA", method = "COLLECTION", withAuthUrl = false))
        .toPact()

    @Test
    @PactVerification(fragment = "createCollectionDeposit")
    fun `a weekly collection comes back scheduled, with no bank URL`() = runBlocking {
        val deposit = ok(repo().createDeposit(KEY, LISA_BY_COLLECTION))
        assertEquals(DepositStatus.SCHEDULED, deposit.status)
        assertNull(deposit.authUrl)
    }

    @Pact(consumer = "mbdemo-app")
    fun overLisaLimit(builder: PactDslWithProvider): RequestResponsePact = builder
        .given(alex)
        .uponReceiving("a request to pay more than alex's Lifetime ISA allowance")
        .createDepositRequest(LISA_OVER_LIMIT)
        .willRespondWith()
        .status(422)
        .body(errorBody("LISA_LIMIT_EXCEEDED"))
        .toPact()

    @Test
    @PactVerification(fragment = "overLisaLimit")
    fun `over the Lifetime ISA allowance gives LISA_LIMIT_EXCEEDED`() = runBlocking {
        assertError(repo().createDeposit(KEY, LISA_OVER_LIMIT), "LISA_LIMIT_EXCEEDED", 422)
    }

    @Pact(consumer = "mbdemo-app")
    fun notEligible(builder: PactDslWithProvider): RequestResponsePact = builder
        .given(sam)
        .uponReceiving("a bank transfer request from a customer who isn't eligible")
        .createDepositRequest(LISA_BY_BANK)
        .willRespondWith()
        .status(403)
        .body(errorBody("USER_NOT_ELIGIBLE"))
        .toPact()

    @Test
    @PactVerification(fragment = "notEligible")
    fun `an ineligible customer gets USER_NOT_ELIGIBLE`() = runBlocking {
        assertError(repo().createDeposit(KEY, LISA_BY_BANK), "USER_NOT_ELIGIBLE", 403)
    }

    @Pact(consumer = "mbdemo-app")
    fun bankDown(builder: PactDslWithProvider): RequestResponsePact = builder
        .given(bankDown)
        .uponReceiving("a bank transfer request while the bank connection is down")
        .createDepositRequest(LISA_BY_BANK)
        .willRespondWith()
        .status(502)
        .body(errorBody("PROVIDER_UNAVAILABLE"))
        .toPact()

    @Test
    @PactVerification(fragment = "bankDown")
    fun `a bank outage gives PROVIDER_UNAVAILABLE, which the app offers to retry`() = runBlocking {
        assertError(repo().createDeposit(KEY, LISA_BY_BANK), "PROVIDER_UNAVAILABLE", 502)
    }

    // ------------------------------------------------------------ GET /deposits/{id}

    @Pact(consumer = "mbdemo-app")
    fun getDeposit(builder: PactDslWithProvider): RequestResponsePact = builder
        .given(awaiting)
        .uponReceiving("a request for one of alex's deposits")
        .path("/deposits/$DEPOSIT_ID")
        .method("GET")
        .matchHeader("Authorization", "Bearer .+", "Bearer test-token")
        .willRespondWith()
        .status(200)
        .body(depositBody(status = "AWAITING_AUTH", accountType = "LISA", method = "IBT", withAuthUrl = true))
        .toPact()

    @Test
    @PactVerification(fragment = "getDeposit")
    fun `the app can poll a deposit's status`() = runBlocking {
        val deposit = ok(repo().deposit(DEPOSIT_ID))
        assertEquals(DepositStatus.AWAITING_AUTH, deposit.status)
        assertEquals(AccountType.LISA, deposit.accountType)
    }

    @Pact(consumer = "mbdemo-app")
    fun depositNotFound(builder: PactDslWithProvider): RequestResponsePact = builder
        .given(alex)
        .uponReceiving("a request for a deposit that doesn't exist")
        .path("/deposits/dep_does_not_exist")
        .method("GET")
        .matchHeader("Authorization", "Bearer .+", "Bearer test-token")
        .willRespondWith()
        .status(404)
        .body(errorBody("DEPOSIT_NOT_FOUND"))
        .toPact()

    @Test
    @PactVerification(fragment = "depositNotFound")
    fun `an unknown deposit gives DEPOSIT_NOT_FOUND`() = runBlocking {
        assertError(repo().deposit("dep_does_not_exist"), "DEPOSIT_NOT_FOUND", 404)
    }

    // ------------------------------------------------------------ POST /deposits/{id}/cancel

    @Pact(consumer = "mbdemo-app")
    fun cancelDeposit(builder: PactDslWithProvider): RequestResponsePact = builder
        .given(awaiting)
        .uponReceiving("a request to cancel a deposit waiting for bank approval")
        .path("/deposits/$DEPOSIT_ID/cancel")
        .method("POST")
        .matchHeader("Authorization", "Bearer .+", "Bearer test-token")
        .willRespondWith()
        .status(200)
        .body(depositBody(status = "ABANDONED", accountType = "LISA", method = "IBT", withAuthUrl = false))
        .toPact()

    @Test
    @PactVerification(fragment = "cancelDeposit")
    fun `cancelling comes back ABANDONED`() = runBlocking {
        assertEquals(DepositStatus.ABANDONED, ok(repo().cancelDeposit(DEPOSIT_ID)).status)
    }

    // ------------------------------------------------------------ shared shapes

    /** POST /deposits with the headers and body the app sends. */
    private fun au.com.dius.pact.consumer.dsl.PactDslRequestWithoutPath.createDepositRequest(
        request: CreateDepositRequest,
    ) = path("/deposits")
        .method("POST")
        .matchHeader("Authorization", "Bearer .+", "Bearer test-token")
        // The app sends a fresh UUID for every new deposit.
        .matchHeader("Idempotency-Key", UUID_REGEX, KEY)
        .body(
            newJsonBody { body ->
                body.stringValue("accountId", request.accountId)
                body.numberValue("amountPence", request.amountPence)
                body.stringValue("method", request.method.name)
                request.returnUrl?.let { body.stringMatcher("returnUrl", "mbdemo(-[a-z0-9]+)?://.+", it) }
            }.build(),
        )

    /**
     * The deposit fields the app reads. The status is an exact value: the app
     * decides what to show from it.
     */
    private fun depositBody(status: String, accountType: String, method: String, withAuthUrl: Boolean) =
        newJsonBody { root ->
            root.`object`("deposit") { d: LambdaDslObject ->
                d.stringType("id", DEPOSIT_ID)
                d.stringType("accountId", "lisa")
                d.stringMatcher("accountType", "LISA|SS_ISA", accountType)
                d.integerType("amountPence", 5_000)
                d.stringMatcher("destination", "CASH|INVESTMENT", "CASH")
                d.stringMatcher("method", "IBT|COLLECTION", method)
                d.stringValue("status", status)
                if (withAuthUrl) d.stringMatcher("authUrl", "https?://.+", "https://bank.example/authorise/pay_1")
                d.stringMatcher("createdAt", "\\d{4}-\\d{2}-\\d{2}T.+", "2026-12-08T10:00:00.000Z")
            }
        }.build()

    /** The error envelope. The code is exact (the app branches on it); the message is any text. */
    private fun errorBody(code: String) = newJsonBody { root ->
        root.`object`("error") { e: LambdaDslObject ->
            e.stringValue("code", code)
            e.stringType("message", "Shown to the customer")
        }
    }.build()

    private fun ok(result: ApiResult<DepositDto>): DepositDto = when (result) {
        is ApiResult.Ok -> result.value
        is ApiResult.Err -> throw AssertionError("expected a deposit, got ${result.code}")
    }

    private fun assertError(result: ApiResult<DepositDto>, code: String, httpStatus: Int) {
        val err = result as? ApiResult.Err ?: throw AssertionError("expected an error, got $result")
        assertEquals(code, err.code)
        assertEquals(httpStatus, err.httpStatus)
    }

    /** The app's real repository and API client, set up like AppContainer, pointed at Pact's mock. */
    private fun repo(): ApiMbDemoRepository {
        val json = Json {
            ignoreUnknownKeys = true
            explicitNulls = false
        }
        val client = OkHttpClient.Builder()
            .addInterceptor { chain ->
                val request = chain.request().newBuilder()
                    .header("Authorization", "Bearer test-token")
                    .build()
                chain.proceed(request)
            }
            .build()
        val api = Retrofit.Builder()
            .baseUrl("${provider.url}/")
            .client(client)
            .addConverterFactory(json.asConverterFactory("application/json".toMediaType()))
            .build()
            .create(MbDemoApi::class.java)
        return ApiMbDemoRepository(api, json)
    }

    private companion object {
        const val KEY = "9f1c2b7e-4d1a-4c3e-9b8a-2f6d5e4c3b2a"
        const val UUID_REGEX = "[0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{12}"
        const val DEPOSIT_ID = "dep_contract_1"
        const val RETURN_URL = "mbdemo-dev://deposit-return"

        val LISA_BY_BANK = CreateDepositRequest(
            accountId = "lisa", amountPence = 5_000, method = Method.IBT, returnUrl = RETURN_URL,
        )
        val LISA_BY_COLLECTION = CreateDepositRequest(
            accountId = "lisa", amountPence = 2_500, method = Method.COLLECTION,
        )
        val LISA_OVER_LIMIT = CreateDepositRequest(
            accountId = "lisa", amountPence = 400_000, method = Method.IBT, returnUrl = RETURN_URL,
        )
    }
}
