package com.mbdemo.app.ui.home

import androidx.lifecycle.ViewModel
import androidx.lifecycle.viewModelScope
import com.mbdemo.app.data.ApiResult
import com.mbdemo.app.data.MbDemoRepository
import com.mbdemo.app.data.Overview
import kotlinx.coroutines.Job
import kotlinx.coroutines.delay
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.flow.asStateFlow
import kotlinx.coroutines.flow.update
import kotlinx.coroutines.launch

data class HomeState(
    val loading: Boolean = true,
    val refreshing: Boolean = false,
    val overview: Overview? = null,
    val error: String? = null,
    /** The server no longer accepts our sign-in (e.g. password changed): go back to Login. */
    val sessionExpired: Boolean = false,
)

class HomeViewModel(
    private val repository: MbDemoRepository,
    private val pollIntervalMs: Long = 4_000,
) : ViewModel() {
    private val _state = MutableStateFlow(HomeState())
    val state: StateFlow<HomeState> = _state.asStateFlow()

    private var pollJob: Job? = null
    private var visible = false

    /** Balances refresh every time Home is shown again, e.g. coming back from the bank (risk #4). */
    fun onResume() {
        visible = true
        refresh()
    }

    fun onPause() {
        visible = false
        pollJob?.cancel()
    }

    fun refresh(userInitiated: Boolean = false) {
        if (userInitiated) _state.update { it.copy(refreshing = true) }
        viewModelScope.launch {
            when (val r = repository.overview()) {
                is ApiResult.Ok -> _state.update { HomeState(loading = false, overview = r.value) }
                is ApiResult.Err -> _state.update {
                    it.copy(loading = false, refreshing = false, error = r.message, sessionExpired = r.httpStatus == 401)
                }
            }
            schedulePoll()
        }
    }

    /** While money is Processing, keep checking so the balance updates by itself when it clears. */
    private fun schedulePoll() {
        pollJob?.cancel()
        val processing = (_state.value.overview?.processingTotalPence ?: 0) > 0
        if (!visible || !processing) return
        pollJob = viewModelScope.launch {
            delay(pollIntervalMs)
            refresh()
        }
    }
}
