export function profileCompletion(user, role = user.activeRole) {
    if (role === "admin")
        return { percent: 100, missing: [] };
    const partner = role === "worker" || role === "business";
    const has = (v, min = 1) => (v ?? "").trim().length >= min;
    const items = [
        { field: "photo", done: has(user.photoUrl), required: false },
        { field: "name", done: has(user.name, 3) && user.name !== "Unnamed", required: true },
        { field: "city", done: has(user.location?.city, 2), required: true },
        { field: "email", done: has(user.email), required: false },
        ...(role === "business" ? [{ field: "businessName", done: has(user.businessName, 2), required: true }] : []),
        ...(partner
            ? [
                { field: "skills", done: user.skills.length > 0, required: true },
                { field: "upi", done: has(user.upiId), required: true },
            ]
            : []),
    ];
    return {
        percent: Math.round((items.filter((i) => i.done).length * 100) / items.length),
        missing: items.filter((i) => i.required && !i.done).map((i) => i.field),
    };
}
