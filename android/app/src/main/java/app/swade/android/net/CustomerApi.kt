package app.swade.android.net

/* SwaDe (customer) endpoints on the shared API client. */

suspend fun ApiClient.tasks(): TaskList = get("/api/v1/tasks", TaskList.serializer())

suspend fun ApiClient.task(id: String): TaskDetail = get("/api/v1/tasks/${segment(id)}", TaskDetail.serializer())

suspend fun ApiClient.turn(body: TurnBody): VoiceReply =
        post("/api/v1/voice/turn", ApiJson.encodeToString(TurnBody.serializer(), body), VoiceReply.serializer())

suspend fun ApiClient.decide(approvalId: String, body: DecideBody): ActionResult =
        post("/api/v1/approvals/${segment(approvalId)}/decide", ApiJson.encodeToString(DecideBody.serializer(), body), ActionResult.serializer())

suspend fun ApiClient.cancelBooking(bookingId: String, body: CancelBookingBody): ActionResult =
        post("/api/v1/bookings/${segment(bookingId)}/cancel", ApiJson.encodeToString(CancelBookingBody.serializer(), body), ActionResult.serializer())

suspend fun ApiClient.respondToProposal(bookingId: String, body: ProposalBody): ActionResult =
        post("/api/v1/bookings/${segment(bookingId)}/proposal", ApiJson.encodeToString(ProposalBody.serializer(), body), ActionResult.serializer())
