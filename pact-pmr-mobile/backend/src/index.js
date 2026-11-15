// Single routed Lambda for the Job + PMR API.
//
//   GET  /boms                      -> BOM master (autofetch)
//   GET  /groups                    -> all groups
//   POST /groups   {productionDate} -> find-or-create the group for a date
//   GET  /groups/{id}               -> { group, jobs, pmrs }
//   POST /submit   SubmitRequest    -> create Job + batch PMR vouchers
//   GET  /submitted                 -> submitted groups with jobs/pmrs + PACT numbers
//   POST /pact/post    {groupId}    -> post a group to PACT (simulated) -> assigns Job/PMR No
//   POST /pact/writeback {...}       -> real bridge write-back of a PACT number
const { ok, fail, parseBody, uuid } = require("./lib");
const db = require("./db");
const boms = require("./boms"); // call via boms.* so tests can pin the BOM source
const { buildVouchers } = require("./voucher");
const pact = require("./pact");

exports.handler = async (event) => {
  const method = event.httpMethod;
  const path = (event.path || "").replace(/\/+$/, "") || "/";
  const seg = path.split("/").filter(Boolean); // e.g. ["groups","abc"]

  try {
    if (method === "OPTIONS") return ok({});

    // /boms
    if (seg[0] === "boms" && method === "GET") return ok({ items: await boms.getBoms() });

    // /groups ...
    if (seg[0] === "groups") {
      if (method === "GET" && seg[1]) {
        const group = await db.get(db.GROUPS, seg[1]);
        if (!group) return fail(404, "Group not found");
        const [jobs, pmrs] = await Promise.all([db.byGroup(db.JOBS, group.id), db.byGroup(db.PMRS, group.id)]);
        return ok({ group, jobs, pmrs });
      }
      if (method === "GET") {
        const groups = (await db.scanAll(db.GROUPS)).sort((a, b) => (b.productionDate || "").localeCompare(a.productionDate || ""));
        return ok({ items: groups });
      }
      if (method === "POST") {
        const body = parseBody(event);
        if (!body.productionDate) return fail(400, "productionDate is required");
        let group = await db.findGroupByDate(body.productionDate);
        let created = false;
        if (!group) {
          group = {
            id: uuid(),
            productionDate: body.productionDate,
            name: `Production ${body.productionDate}`,
            status: "open",
            createdBy: body.createdBy || "unknown",
            createdAt: new Date().toISOString(),
          };
          await db.put(db.GROUPS, group);
          created = true;
        }
        return ok({ group, created });
      }
    }

    // /submit
    if (seg[0] === "submit" && method === "POST") {
      const body = parseBody(event); // SubmitRequest
      if (!body.groupId || !body.productionDate) return fail(400, "groupId and productionDate are required");
      if (!Array.isArray(body.rows) || body.rows.length === 0) return fail(400, "Select at least one product");

      const group = await db.get(db.GROUPS, body.groupId);
      if (!group) return fail(404, "Group not found");

      const bomsByCode = await boms.getBomsByCode();
      const { jobs, pmrs } = buildVouchers(body, bomsByCode, { id: uuid, now: () => new Date().toISOString() });

      // Persist. (For a re-submit/edit you'd clear prior rows for the group first;
      // kept simple here — new submit appends new vouchers.)
      await Promise.all([
        ...jobs.map((j) => db.put(db.JOBS, j)),
        ...pmrs.map((p) => db.put(db.PMRS, p)),
      ]);
      group.status = "submitted";
      await db.put(db.GROUPS, group);

      return ok({ groupId: group.id, jobs, pmrs }, 201);
    }

    // /submitted
    if (seg[0] === "submitted" && method === "GET") {
      const groups = (await db.scanAll(db.GROUPS))
        .filter((g) => g.status !== "open")
        .sort((a, b) => (b.productionDate || "").localeCompare(a.productionDate || ""));
      const detailed = await Promise.all(groups.map(async (g) => {
        const [jobs, pmrs] = await Promise.all([db.byGroup(db.JOBS, g.id), db.byGroup(db.PMRS, g.id)]);
        return { group: g, jobs, pmrs };
      }));
      return ok({ items: detailed });
    }

    // /pact/post  and  /pact/writeback
    if (seg[0] === "pact" && method === "POST") {
      const body = parseBody(event);
      if (seg[1] === "writeback") return ok(await pact.writeback(body));
      if (seg[1] === "post") {
        if (!body.groupId) return fail(400, "groupId is required");
        const group = await db.get(db.GROUPS, body.groupId);
        if (!group) return fail(404, "Group not found");
        const [jobs, pmrs] = await Promise.all([db.byGroup(db.JOBS, group.id), db.byGroup(db.PMRS, group.id)]);
        const res = await pact.simulatePost(group, jobs, pmrs);
        group.status = "posted";
        await db.put(db.GROUPS, group);
        return ok({ groupId: group.id, ...res });
      }
    }

    return fail(404, `No route for ${method} ${path}`);
  } catch (err) {
    console.error(err);
    return fail(500, err.message || "Internal error");
  }
};
