// const express = require("express");
// const PricingMaster = require("../models/PricingMaster");

// const router = express.Router();

// function requireAdmin(req, res, next) {
//   const role = req.headers["x-user-role"] || req.body?.callerRole || "";
//   if (role === "admin" || role === "super-admin") return next();
//   return res.status(403).json({ success: false, message: "Admin access required." });
// }

// function requireSuperAdmin(req, res, next) {
//   const role = req.headers["x-user-role"] || req.body?.callerRole || "";
//   if (role === "super-admin") return next();
//   return res.status(403).json({ success: false, message: "Super-admin access required." });
// }

// async function getNextId() {
//   const last = await PricingMaster.findOne().sort({ pricing_master_id: -1 });
//   return last?.pricing_master_id ? last.pricing_master_id + 1 : 1;
// }

// // GET /api/pricing-master
// router.get("/", requireAdmin, async (req, res) => {
//   try {
//     const { page = 1, limit = 20, search } = req.query;

//     const filter = {};
//     if (search) {
//       filter.$or = [
//         { functionality: new RegExp(search, "i") },
//         { comments: new RegExp(search, "i") },
//         { pricing_plan_name: new RegExp(search, "i") },
//         { pricing_master_id: isNaN(Number(search)) ? -1 : Number(search) },
//       ];
//     }

//     const skip = (Number(page) - 1) * Number(limit);
//     const total = await PricingMaster.countDocuments(filter);

//     const docs = await PricingMaster.find(filter)
//       .sort({ pricing_master_id: 1 })
//       .skip(skip)
//       .limit(Number(limit))
//       .lean();

//     res.json({
//       success: true,
//       data: docs,
//       total,
//       page: Number(page),
//       pages: Math.ceil(total / Number(limit)),
//     });
//   } catch (error) {
//     res.status(500).json({ success: false, message: error.message });
//   }
// });

// // GET /api/pricing-master/plans — Public route for Flutter app
// router.get("/plans", async (req, res) => {
//   try {
//     const plans = await PricingMaster.find({
//       pricing_plan_name: { $in: ["Free Trial", "Individual", "Academy", "Organisation"] }
//     });

//     res.json(plans);
//   } catch (error) {
//     res.status(500).json({ success: false, message: error.message });
//   }
// });

// // GET /api/pricing-master/:id
// router.get("/:id", requireAdmin, async (req, res) => {
//   try {
//     const doc = await PricingMaster.findById(req.params.id).lean();

//     if (!doc) {
//       return res.status(404).json({ success: false, message: "Pricing master record not found." });
//     }

//     res.json({ success: true, data: doc });
//   } catch (error) {
//     res.status(500).json({ success: false, message: error.message });
//   }
// });

// // POST /api/pricing-master
// router.post("/", requireAdmin, async (req, res) => {
//   try {
//     const {
//       pricing_master_id,
//       pricing_plan_name,
//       validity,
//       credit_limit,
//       price,
//       functionality,
//       credits_per_unit,
//       modified_by,
//       comments,
//     } = req.body;

//     if (!functionality?.trim()) {
//       return res.status(400).json({ success: false, message: "Functionality is required." });
//     }

//     if (credits_per_unit === undefined || credits_per_unit === null || Number.isNaN(Number(credits_per_unit))) {
//       return res.status(400).json({ success: false, message: "Valid credits_per_unit is required." });
//     }

//     const exists = await PricingMaster.findOne({ functionality: functionality.trim() });
//     if (exists) {
//       return res.status(409).json({ success: false, message: "Functionality already exists." });
//     }

//     const doc = await PricingMaster.create({
//       pricing_master_id: pricing_master_id || (await getNextId()),
//       pricing_plan_name,
//       validity,
//       credit_limit,
//       price,
//       functionality: functionality.trim().toLowerCase(),
//       credits_per_unit: Number(credits_per_unit),
//       modified_by: modified_by || req.body?.callerEmail || req.body?.callerUsername || "admin",
//       modified_at: new Date(),
//       comments: comments || "",
//     });

//     res.status(201).json({ success: true, data: doc, message: "Pricing master record created." });
//   } catch (error) {
//     res.status(500).json({ success: false, message: error.message });
//   }
// });

// // PUT /api/pricing-master/:id
// router.put("/:id", requireAdmin, async (req, res) => {
//   try {
//     const {
//       pricing_master_id,
//       pricing_plan_name,
//       validity,
//       credit_limit,
//       price,
//       functionality,
//       credits_per_unit,
//       modified_by,
//       comments,
//     } = req.body;

//     if (!functionality?.trim()) {
//       return res.status(400).json({ success: false, message: "Functionality is required." });
//     }

//     if (credits_per_unit === undefined || credits_per_unit === null || Number.isNaN(Number(credits_per_unit))) {
//       return res.status(400).json({ success: false, message: "Valid credits_per_unit is required." });
//     }

//     const duplicate = await PricingMaster.findOne({
//       functionality: functionality.trim().toLowerCase(),
//       _id: { $ne: req.params.id },
//     });

//     if (duplicate) {
//       return res.status(409).json({ success: false, message: "Functionality already exists." });
//     }

//     const doc = await PricingMaster.findByIdAndUpdate(
//       req.params.id,
//       {
//         pricing_master_id: Number(pricing_master_id),
//         pricing_plan_name,
//         validity,
//         credit_limit,
//         price,
//         functionality: functionality.trim().toLowerCase(),
//         credits_per_unit: Number(credits_per_unit),
//         modified_by: modified_by || req.body?.callerEmail || req.body?.callerUsername || "admin",
//         modified_at: new Date(),
//         comments: comments || "",
//       },
//       { new: true, runValidators: true }
//     );

//     if (!doc) {
//       return res.status(404).json({ success: false, message: "Pricing master record not found." });
//     }

//     res.json({ success: true, data: doc, message: "Pricing master record updated." });
//   } catch (error) {
//     res.status(500).json({ success: false, message: error.message });
//   }
// });

// // PATCH /api/pricing-master/:id
// router.patch("/:id", requireAdmin, async (req, res) => {
//   try {
//     const update = { ...req.body };

//     if (update.functionality && typeof update.functionality === "string") {
//       update.functionality = update.functionality.trim();
//     }

//     if (update.credits_per_unit !== undefined) {
//       update.credits_per_unit = Number(update.credits_per_unit);
//       if (Number.isNaN(update.credits_per_unit)) {
//         return res.status(400).json({ success: false, message: "Valid credits_per_unit is required." });
//       }
//     }

//     update.modified_by =
//       update.modified_by || req.body?.callerEmail || req.body?.callerUsername || "admin";
//     update.modified_at = new Date();

//     const doc = await PricingMaster.findByIdAndUpdate(
//       req.params.id,
//       update,
//       { new: true, runValidators: true }
//     );

//     if (!doc) {
//       return res.status(404).json({ success: false, message: "Pricing master record not found." });
//     }

//     res.json({ success: true, data: doc, message: "Pricing master record updated." });
//   } catch (error) {
//     res.status(500).json({ success: false, message: error.message });
//   }
// });

// // DELETE /api/pricing-master/:id
// router.delete("/:id", requireSuperAdmin, async (req, res) => {
//   try {
//     const doc = await PricingMaster.findByIdAndDelete(req.params.id);

//     if (!doc) {
//       return res.status(404).json({ success: false, message: "Pricing master record not found." });
//     }

//     res.json({ success: true, message: "Pricing master record deleted." });
//   } catch (error) {
//     res.status(500).json({ success: false, message: error.message });
//   }
// });

// module.exports = router;