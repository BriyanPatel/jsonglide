package main

import "encoding/json"

// omitzero needs Go 1.24 or newer.

type Nasty struct {
	People  []Person          `json:"people"`
	ByDay   map[string]*ByDay `json:"by day"`
	Tree    Tree              `json:"tree"`
	Chain   Chain             `json:"chain"`
	Orders  []Order           `json:"orders"`
	Carts   []Cart            `json:"carts"`
	String  String            `json:"string"`
	Option  Option            `json:"option"`
	Date    Date              `json:"date"`
	Record  Record            `json:"Record"`
	Empty   map[string]any    `json:"empty"`
	Pairs   [][]int64         `json:"pairs"`
	What    What              `json:"what"`
	OddKeys OddKeys           `json:"odd keys"`
}

type Person struct {
	ID          int64    `json:"id"`
	UserName    string   `json:"userName"`
	URLPath     string   `json:"URLPath"`
	HomeAddress *Address `json:"home_address"`
	WorkAddress Address  `json:"work_address"`
	// A date, such as 2001-02-28.
	Born  string  `json:"born"`
	Type  string  `json:"type"`
	Score float64 `json:"score"`
	Wide  uint64  `json:"wide"`
	// Too large for a number type, such as 123456789012345678901234567890.
	Huge json.Number `json:"huge"`
	Tags []*string   `json:"tags"`
	// Holds numbers and text.
	Mix json.RawMessage `json:"mix"`
	// Always null here.
	Nothing any     `json:"nothing"`
	Class   string  `json:"class"`
	Self    bool    `json:"self"`
	Self2   int64   `json:"Self"`
	Nick    *string `json:"nick,omitempty"`
	// Too large for a number type, such as 1e400.
	Far *json.Number `json:"far,omitempty"`
	// A float64 rounds 0.12345678901234567890.
	Long *float64 `json:"long,omitempty"`
}

type ByDay struct {
	Sold int64      `json:"sold"`
	Back []*float64 `json:"back,omitzero"`
}

type Tree struct {
	Name     string `json:"name"`
	Children []Tree `json:"children"`
}

type Chain struct {
	Value int64  `json:"value"`
	Next  *Chain `json:"next"`
}

type Order struct {
	Total int64  `json:"total"`
	Items []Item `json:"items"`
	// A date with time, such as 2024-01-01T10:00:00Z.
	At string `json:"at"`
}

type Cart struct {
	Items []CartItem `json:"items"`
}

type String struct {
	Vec int64 `json:"Vec"`
}

type Option struct {
	Some float64 `json:"Some"`
}

type Date struct {
	List []int64 `json:"list"`
}

type Record struct {
	A A `json:"a"`
}

type What struct {
	In []json.RawMessage `json:"in"`
}

type OddKeys struct {
	// "" is left out: encoding/json has no way to name this key.
	// "a,b" is left out: encoding/json has no way to name this key.
	// "a\"b" is left out: encoding/json has no way to name this key.
	// "a\\b" is left out: encoding/json has no way to name this key.
	// "a`b" is left out: encoding/json has no way to name this key.
	Field    int64 `json:"-,"`
	Field1st int64 `json:"1st"`
	// "😀" is left out: encoding/json has no way to name this key.
	Ref int64 `json:"$ref"`
	AB  int64 `json:"a.b"`
	AB2 int64 `json:"a-b"`
	AB3 int64 `json:"a_b"`
	AB4 int64 `json:"aB"`
	// "\u202e*/" is left out: encoding/json has no way to name this key.
	Línea int64 `json:"línea"`
	X名前   int64 `json:"名前"`
	// "नाम" is left out: encoding/json has no way to name this key.
	İx int64 `json:"İx"`
	FI int64 `json:"ﬁ"`
	// "line\u000abreak" is left out: encoding/json has no way to name this key.
	Script      int64 `json:"</script>"`
	Proto       int64 `json:"__proto__"`
	Constructor int64 `json:"constructor"`
	X           int64 `json:"${x}"`
	// "\u2028" is left out: encoding/json has no way to name this key.
	// "é" is left out: encoding/json has no way to name this key.
	É          int64  `json:"é"`
	ID         int64  `json:"ID"`
	ID2        int64  `json:"id"`
	ID3        int64  `json:"Id"`
	Field2     int64  `json:"_"`
	X2         int64  `json:"#[x]"`
	ToString   int64  `json:"toString"`
	HashCode   int64  `json:"hashCode"`
	Component1 int64  `json:"component1"`
	Copy       int64  `json:"copy"`
	Type       string `json:"type"`
	Object     string `json:"object"`
	Val        string `json:"val"`
	Func       string `json:"func"`
	Enum       string `json:"enum"`
	Async      string `json:"async"`
	Gen        string `json:"gen"`
	Crate      string `json:"crate"`
	Super      string `json:"super"`
	Fun        string `json:"fun"`
	Typeof     string `json:"typeof"`
	// A date with time, such as 2024-01-01 10:00:00.
	When string `json:"when"`
}

type Address struct {
	Street string `json:"street"`
	Zip    int64  `json:"zip"`
}

type Item struct {
	Sku     string         `json:"sku"`
	Options [][]ItemOption `json:"options"`
}

type CartItem struct {
	Sku   string `json:"sku"`
	Count int64  `json:"count"`
}

type A struct {
	List string `json:"list"`
}

type ItemOption struct {
	Size string `json:"size"`
}
