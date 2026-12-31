package ir.timifi.phone

import java.nio.ByteBuffer

// The last row of an Android image need not include trailing stride padding.
// Keep just the visible RGBA bytes and leave the ImageReader buffer untouched.
internal fun packedRgba(source: ByteBuffer, width: Int, height: Int, stride: Int): ByteBuffer {
  require(width > 0 && height > 0 && width <= Int.MAX_VALUE / 4)
  val row = width * 4
  require(stride >= row && (height - 1L) * stride + row <= source.remaining())
  val input = source.slice()
  if (stride == row) return input
  val packed = ByteBuffer.allocate(row * height)
  repeat(height) { y ->
    val offset = y * stride
    input.limit(offset + row)
    input.position(offset)
    packed.put(input)
  }
  packed.flip()
  return packed
}
