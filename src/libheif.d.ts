/** The functions of libheif-js that heicify calls. Its own types don't cover this file. */
declare module 'libheif-js/libheif-wasm/libheif-bundle.mjs' {
  interface Failure {
    code: unknown;
    message: string;
  }
  interface Plane {
    id: unknown;
    width: number;
    height: number;
    stride: number;
    data: Uint8Array;
  }
  export interface LibHeif {
    heif_error_Ok: unknown;
    heif_colorspace_RGB: unknown;
    heif_chroma_interleaved_RGBA: unknown;
    heif_channel_interleaved: unknown;
    heif_context_alloc(): object | null;
    heif_context_free(context: object): void;
    heif_context_read_from_memory(context: object, bytes: Uint8Array): Failure;
    heif_js_context_get_list_of_top_level_image_IDs(context: object): number[] | Failure;
    heif_js_context_get_image_handle(context: object, id: number): object | Failure;
    heif_js_context_get_primary_image_handle(context: object): object | Failure;
    heif_image_handle_get_width(handle: object): number;
    heif_image_handle_get_height(handle: object): number;
    heif_image_handle_release(handle: object): void;
    heif_js_decode_image2(
      handle: object,
      colorspace: unknown,
      chroma: unknown,
    ): Promise<{ image: object; channels: Plane[] } | Failure>;
    heif_image_release(image: object): void;
  }
  export default function start(): LibHeif;
}
