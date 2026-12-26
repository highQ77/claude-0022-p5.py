//! WebAssembly interface. The host calls `alloc`, writes UTF-8 source, calls
//! `compile`, reads a length-prefixed JSON reply, and frees both buffers.
mod compiler;
mod scope;
mod tables;

use compiler::{Options, json_str};

#[unsafe(no_mangle)]
pub extern "C" fn alloc(len: usize) -> *mut u8 {
    Box::into_raw(vec![0u8; len].into_boxed_slice()) as *mut u8
}

/// # Safety
/// `ptr` and `len` must come from `alloc`, or from `compile` (4 + JSON length).
#[unsafe(no_mangle)]
pub unsafe extern "C" fn dealloc(ptr: *mut u8, len: usize) {
    drop(unsafe { Box::from_raw(std::ptr::slice_from_raw_parts_mut(ptr, len)) });
}

/// # Safety
/// `ptr` must point to `len` readable bytes.
#[unsafe(no_mangle)]
pub unsafe extern "C" fn compile(ptr: *const u8, len: usize, main: u32) -> *mut u8 {
    let bytes = unsafe { std::slice::from_raw_parts(ptr, len) };
    let json = match std::str::from_utf8(bytes) {
        Err(_) => r#"{"ok":false,"message":"source is not UTF-8","line":1,"column":1}"#.to_string(),
        Ok(src) => match compiler::compile(src, Options { main: main != 0 }) {
            Ok(o) => format!(
                r#"{{"ok":true,"code":{},"mappings":{},"imports":[{}]}}"#,
                json_str(&o.code), json_str(&o.mappings),
                o.imports.iter().map(|s| json_str(s)).collect::<Vec<_>>().join(",")
            ),
            Err(e) => {
                let before = &src[..e.pos.min(src.len())];
                let line = before.matches('\n').count() + 1;
                let column = before.rsplit('\n').next().unwrap_or("").chars().count() + 1;
                format!(r#"{{"ok":false,"message":{},"line":{line},"column":{column}}}"#, json_str(&e.msg))
            }
        },
    };
    let mut out = (json.len() as u32).to_le_bytes().to_vec();
    out.extend_from_slice(json.as_bytes());
    Box::into_raw(out.into_boxed_slice()) as *mut u8
}
