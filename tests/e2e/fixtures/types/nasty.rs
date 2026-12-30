// Cargo.toml: serde = { version = "1", features = ["derive"] }, serde_json = { version = "1", features = ["arbitrary_precision", "float_roundtrip"] }

use serde::{Deserialize, Serialize};
use std::collections::HashMap;

#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
pub struct Nasty {
    pub people: Vec<Person>,
    #[serde(rename = "by day")]
    pub by_day: HashMap<String, Option<ByDay>>,
    pub tree: Tree,
    pub chain: Chain,
    pub orders: Vec<Order>,
    pub carts: Vec<Cart>,
    pub string: NastyString,
    pub option: NastyOption,
    pub date: Date,
    #[serde(rename = "Record")]
    pub record: Record,
    pub empty: HashMap<String, serde_json::Value>,
    pub pairs: Vec<Vec<i64>>,
    pub what: What,
    #[serde(rename = "odd keys")]
    pub odd_keys: OddKeys,
}

#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
pub struct Person {
    pub id: i64,
    #[serde(rename = "userName")]
    pub user_name: String,
    #[serde(rename = "URLPath")]
    pub url_path: String,
    pub home_address: Option<Address>,
    pub work_address: Address,
    /// A date, such as 2001-02-28.
    pub born: String,
    pub r#type: String,
    pub score: f64,
    pub wide: u64,
    /// Too large for a number type, such as 123456789012345678901234567890.
    pub huge: serde_json::Number,
    pub tags: Vec<Option<String>>,
    /// Holds numbers and text.
    pub mix: serde_json::Value,
    /// Always null here.
    pub nothing: Option<serde_json::Value>,
    pub class: String,
    #[serde(rename = "self")]
    pub self_: bool,
    #[serde(rename = "Self")]
    pub self2: i64,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub nick: Option<String>,
    /// Too large for a number type, such as 1e400.
    #[serde(skip_serializing_if = "Option::is_none")]
    pub far: Option<serde_json::Number>,
    /// An f64 rounds 0.12345678901234567890.
    #[serde(skip_serializing_if = "Option::is_none")]
    pub long: Option<f64>,
}

#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
pub struct ByDay {
    pub sold: i64,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub back: Option<Vec<Option<f64>>>,
}

#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
pub struct Tree {
    pub name: String,
    pub children: Vec<Tree>,
}

#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
pub struct Chain {
    pub value: i64,
    pub next: Option<Box<Chain>>,
}

#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
pub struct Order {
    pub total: i64,
    pub items: Vec<Item>,
    /// A date with time, such as 2024-01-01T10:00:00Z.
    pub at: String,
}

#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
pub struct Cart {
    pub items: Vec<CartItem>,
}

#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
pub struct NastyString {
    #[serde(rename = "Vec")]
    pub vec: i64,
}

#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
pub struct NastyOption {
    #[serde(rename = "Some")]
    pub some: f64,
}

#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
pub struct Date {
    pub list: Vec<i64>,
}

#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
pub struct Record {
    pub a: A,
}

#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
pub struct What {
    pub r#in: Vec<Option<serde_json::Value>>,
}

#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
pub struct OddKeys {
    #[serde(rename = "")]
    pub field: i64,
    #[serde(rename = "a,b")]
    pub a_b2: i64,
    #[serde(rename = "a\"b")]
    pub a_b3: i64,
    #[serde(rename = "a\\b")]
    pub a_b4: i64,
    #[serde(rename = "a`b")]
    pub a_b5: i64,
    #[serde(rename = "-")]
    pub field2: i64,
    #[serde(rename = "1st")]
    pub field_1st: i64,
    #[serde(rename = "😀")]
    pub field3: i64,
    #[serde(rename = "$ref")]
    pub r#ref: i64,
    #[serde(rename = "a.b")]
    pub a_b6: i64,
    #[serde(rename = "a-b")]
    pub a_b7: i64,
    pub a_b: i64,
    #[serde(rename = "aB")]
    pub a_b8: i64,
    #[serde(rename = "\u{202e}*/")]
    pub field4: i64,
    pub línea: i64,
    pub 名前: i64,
    #[serde(rename = "नाम")]
    pub न_म: i64,
    #[serde(rename = "İx")]
    pub ix: i64,
    pub ﬁ: i64,
    #[serde(rename = "line\u{a}break")]
    pub line_break: i64,
    #[serde(rename = "</script>")]
    pub script: i64,
    #[serde(rename = "__proto__")]
    pub proto: i64,
    pub constructor: i64,
    #[serde(rename = "${x}")]
    pub x: i64,
    #[serde(rename = "\u{2028}")]
    pub field5: i64,
    #[serde(rename = "é")]
    pub é2: i64,
    pub é: i64,
    #[serde(rename = "ID")]
    pub id2: i64,
    pub id: i64,
    #[serde(rename = "Id")]
    pub id3: i64,
    #[serde(rename = "_")]
    pub field6: i64,
    #[serde(rename = "#[x]")]
    pub x2: i64,
    #[serde(rename = "toString")]
    pub to_string: i64,
    #[serde(rename = "hashCode")]
    pub hash_code: i64,
    pub component1: i64,
    pub copy: i64,
    pub r#type: String,
    pub object: String,
    pub val: String,
    pub func: String,
    pub r#enum: String,
    pub r#async: String,
    pub r#gen: String,
    #[serde(rename = "crate")]
    pub crate_: String,
    #[serde(rename = "super")]
    pub super_: String,
    pub fun: String,
    pub r#typeof: String,
    /// A date with time, such as 2024-01-01 10:00:00.
    pub when: String,
}

#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
pub struct Address {
    pub street: String,
    pub zip: i64,
}

#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
pub struct Item {
    pub sku: String,
    pub options: Vec<Vec<ItemOption>>,
}

#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
pub struct CartItem {
    pub sku: String,
    pub count: i64,
}

#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
pub struct A {
    pub list: String,
}

#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
pub struct ItemOption {
    pub size: String,
}
