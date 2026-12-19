//! Pinned source policy text and legacy review bounds.
use serde_json::Value;
use std::sync::OnceLock;
pub(crate) fn data() -> &'static Value {
    static DATA: OnceLock<Value> = OnceLock::new();
    DATA.get_or_init(|| {
        serde_json::from_str(include_str!("policies.json"))
            .expect("audited compiled tariff policy constants")
    })
}
pub(super) fn family(family: &str) -> Option<&'static Value> {
    data()["policies"].get(family)
}
// Both engines use the same review bounds, independently of any salary table.
pub(crate) fn bundled_review() -> &'static Value {
    static REVIEW: OnceLock<Value> = OnceLock::new();
    REVIEW.get_or_init(|| {
        serde_json::from_str(include_str!("review.json")).expect("compiled tariff review periods")
    })
}
pub(super) fn reviewed(review: &Value, family: &str, date: &str) -> bool {
    review["from"].as_str().is_some_and(|from| date >= from)
        && review["until"][family]
            .as_str()
            .is_some_and(|until| date <= until)
}
pub(super) fn scope_source() -> &'static Value {
    &data()["scopeSource"]
}
pub(super) fn weekly_assumption() -> &'static str {
    data()["weeklyAssumption"]
        .as_str()
        .expect("compiled policy assumption")
}
