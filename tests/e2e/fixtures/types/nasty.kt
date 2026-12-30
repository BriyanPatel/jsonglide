// Needs the Gradle plugin "plugin.serialization" and the library kotlinx-serialization-json.

import java.math.BigDecimal
import kotlinx.serialization.ExperimentalSerializationApi
import kotlinx.serialization.KSerializer
import kotlinx.serialization.SerialName
import kotlinx.serialization.Serializable
import kotlinx.serialization.descriptors.PrimitiveKind
import kotlinx.serialization.descriptors.PrimitiveSerialDescriptor
import kotlinx.serialization.encoding.Decoder
import kotlinx.serialization.encoding.Encoder
import kotlinx.serialization.json.JsonDecoder
import kotlinx.serialization.json.JsonElement
import kotlinx.serialization.json.JsonEncoder
import kotlinx.serialization.json.JsonUnquotedLiteral
import kotlinx.serialization.json.jsonPrimitive

@Serializable
data class Nasty(
    val people: List<Person>,
    @SerialName("by day")
    val byDay: Map<String, ByDay?>,
    val tree: Tree,
    val chain: Chain,
    val orders: List<Order>,
    val carts: List<Cart>,
    val string: NastyString,
    val option: Option,
    val date: Date,
    @SerialName("Record")
    val record: Record,
    val empty: Map<String, JsonElement>,
    val pairs: List<List<Long>>,
    val what: What,
    @SerialName("odd keys")
    val oddKeys: OddKeys,
)

@Serializable
data class Person(
    val id: Long,
    val userName: String,
    @SerialName("URLPath")
    val urlPath: String,
    @SerialName("home_address")
    val homeAddress: Address?,
    @SerialName("work_address")
    val workAddress: Address,
    /** A date, such as 2001-02-28. */
    val born: String,
    val type: String,
    val score: Double,
    val wide: ULong,
    /** Too large for a number type, such as 123456789012345678901234567890. */
    val huge: BigNumber,
    val tags: List<String?>,
    /** Holds numbers and text. */
    val mix: JsonElement,
    /** Always null here. */
    val nothing: JsonElement?,
    val `class`: String,
    val self: Boolean,
    @SerialName("Self")
    val self2: Long,
    val nick: String? = null,
    /** Too large for a number type, such as 1e400. */
    val far: BigNumber? = null,
    /** A Double rounds 0.12345678901234567890. */
    val long: Double? = null,
)

@Serializable
data class ByDay(
    val sold: Long,
    val back: List<Double?>? = null,
)

@Serializable
data class Tree(
    val name: String,
    val children: List<Tree>,
)

@Serializable
data class Chain(
    val value: Long,
    val next: Chain?,
)

@Serializable
data class Order(
    val total: Long,
    val items: List<Item>,
    /** A date with time, such as 2024-01-01T10:00:00Z. */
    val at: String,
)

@Serializable
data class Cart(
    val items: List<CartItem>,
)

@Serializable
data class NastyString(
    @SerialName("Vec")
    val vec: Long,
)

@Serializable
data class Option(
    @SerialName("Some")
    val some: Double,
)

@Serializable
data class Date(
    val list: List<Long>,
)

@Serializable
data class Record(
    val a: A,
)

@Serializable
data class What(
    val `in`: List<JsonElement?>,
)

@Serializable
data class OddKeys(
    @SerialName("")
    val field: Long,
    @SerialName("a,b")
    val aB2: Long,
    @SerialName("a\"b")
    val aB3: Long,
    @SerialName("a\\b")
    val aB4: Long,
    @SerialName("a`b")
    val aB5: Long,
    @SerialName("-")
    val field2: Long,
    @SerialName("1st")
    val field1st: Long,
    @SerialName("😀")
    val field3: Long,
    @SerialName("\$ref")
    val ref: Long,
    @SerialName("a.b")
    val aB6: Long,
    @SerialName("a-b")
    val aB7: Long,
    @SerialName("a_b")
    val aB8: Long,
    val aB: Long,
    @SerialName("\u202e*/")
    val field4: Long,
    val línea: Long,
    val 名前: Long,
    @SerialName("नाम")
    val नम: Long,
    @SerialName("İx")
    val ix: Long,
    val ﬁ: Long,
    @SerialName("line\u000abreak")
    val lineBreak: Long,
    @SerialName("</script>")
    val script: Long,
    @SerialName("__proto__")
    val proto: Long,
    val constructor: Long,
    @SerialName("\${x}")
    val x: Long,
    @SerialName("\u2028")
    val field5: Long,
    @SerialName("é")
    val é2: Long,
    val é: Long,
    @SerialName("ID")
    val id2: Long,
    val id: Long,
    @SerialName("Id")
    val id3: Long,
    @SerialName("_")
    val field6: Long,
    @SerialName("#[x]")
    val x2: Long,
    val toString: Long,
    val hashCode: Long,
    val component1: Long,
    val copy: Long,
    val type: String,
    val `object`: String,
    val `val`: String,
    val func: String,
    val enum: String,
    val async: String,
    val gen: String,
    val crate: String,
    val `super`: String,
    val `fun`: String,
    val `typeof`: String,
    /** A date with time, such as 2024-01-01 10:00:00. */
    val `when`: String,
)

@Serializable
data class Address(
    val street: String,
    val zip: Long,
)

@Serializable
data class Item(
    val sku: String,
    val options: List<List<ItemOption>>,
)

@Serializable
data class CartItem(
    val sku: String,
    val count: Long,
)

@Serializable
data class A(
    val list: String,
)

@Serializable
data class ItemOption(
    val size: String,
)

/** A number of any size. */
@Serializable(BigNumberSerializer::class)
@JvmInline
value class BigNumber(val value: BigDecimal)

@OptIn(ExperimentalSerializationApi::class)
object BigNumberSerializer : KSerializer<BigNumber> {
    override val descriptor = PrimitiveSerialDescriptor("BigNumber", PrimitiveKind.DOUBLE)
    override fun deserialize(decoder: Decoder) = BigNumber(BigDecimal((decoder as JsonDecoder).decodeJsonElement().jsonPrimitive.content))
    override fun serialize(encoder: Encoder, value: BigNumber) = (encoder as JsonEncoder).encodeJsonElement(JsonUnquotedLiteral(value.value.toString()))
}
