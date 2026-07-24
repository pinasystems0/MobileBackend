# Backend Verification - Hotels & Lodging companyCode Fix

## Step 1: Add pre("save") auto-increment hook to HotelsLodgingProfile model
- [x] Add Counter import to HotelsLodgingProfile.js ✅
- [x] Add pre("save") hook identical to TravelAgencyProfile's pattern ✅
- [x] Use counter id: "hotelsLodgingCompanyCode" ✅
- [x] Remove `required: true` from companyCode to match Travel Agency ✅

## Step 2: Remove companyCode from route handler
- [x] Remove `companyCode: Date.now()` from hotelsLodgingRoutes.js ✅

