# Backend Migration TODO

## Centralized Notification Migration (Registration + Welcome)

### Phase 1 - Registration migration (in progress)
- [x] Implement/fix `backend/src/services/NotificationService.js` with `sendTemplate(templateCode, userId)`
- [x] Migrate `backend/src/routes/registrationSuccessNotificationRoute.js` to call `NotificationService.sendTemplate("REGISTRATION_SUCCESS", userId)`
- [x] Ensure required logs for registration flow match spec

- [ ] Validate there are no remaining direct registration success FCM/local calls

### Phase 2 - Welcome migration (pending approval)
- [ ] Identify current Welcome notification trigger file(s)
- [ ] Migrate Welcome to `await NotificationService.sendTemplate("WELCOME", userId)`
- [ ] Add welcome idempotency (exactly once per login session)

### Phase 3 - Cleanup / Final validation
- [ ] Remove old registration/welcome notification helpers
- [ ] Final validation for duplication + logging strings

