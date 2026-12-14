#![no_std]

// Layout in UTF-16 code units: one output flag per row, newline-separated
// documents, then the space-separated search tokens. No heap or imports.
const CAPACITY: usize = 32768;
static mut BUFFER: [u16; CAPACITY] = [0; CAPACITY];

#[panic_handler]
fn panic(_: &core::panic::PanicInfo<'_>) -> ! {
    core::arch::wasm32::unreachable()
}

#[no_mangle]
pub extern "C" fn buffer() -> *mut u16 {
    core::ptr::addr_of_mut!(BUFFER).cast::<u16>()
}

#[no_mangle]
pub extern "C" fn search(rows: usize, query_start: usize, end: usize) -> usize {
    if rows > query_start || query_start >= end || end > CAPACITY {
        return 0;
    }
    // SAFETY: this module has no imports, threads or reentrant calls. The host
    // writes to the fixed buffer only before this synchronous call.
    let data = unsafe { core::slice::from_raw_parts_mut(buffer(), end) };
    let (index, query) = data.split_at_mut(query_start);
    let (flags, text) = index.split_at_mut(rows);
    let mut count = 0;
    for (flag, row) in flags.iter_mut().zip(text.split(|&c| c == 10)) {
        let matches = query.split(|&c| c == 32).all(|token| {
            !token.is_empty() && row.windows(token.len()).any(|part| part == token)
        });
        *flag = matches as u16;
        count += 1;
    }
    count
}
