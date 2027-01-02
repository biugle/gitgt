/// Current resident memory of the native application process. OS WebView helper allocations
/// are separate processes; the UI exposes that scope instead of guessing their ownership.
#[tauri::command]
pub fn app_memory_usage() -> Result<u64, String> {
    resident_bytes()
}
#[cfg(target_os = "macos")]
fn resident_bytes() -> Result<u64, String> {
    // The Mach C macro reads this libSystem task port; no additional wrapper or dependency is needed.
    unsafe extern "C" {
        static mach_task_self_: libc::mach_port_t;
    }
    let mut info: libc::mach_task_basic_info_data_t = unsafe { std::mem::zeroed() };
    let mut count = libc::MACH_TASK_BASIC_INFO_COUNT;
    let result = unsafe {
        libc::task_info(
            mach_task_self_,
            libc::MACH_TASK_BASIC_INFO,
            (&mut info as *mut libc::mach_task_basic_info_data_t).cast(),
            &mut count,
        )
    };
    if result != 0 {
        return Err(format!("Memory measurement failed: {result}"));
    }
    Ok(info.resident_size)
}
#[cfg(target_os = "windows")]
fn resident_bytes() -> Result<u64, String> {
    #[repr(C)]
    struct Counters {
        cb: u32,
        faults: u32,
        peak: usize,
        working: usize,
        pool_peak: usize,
        pool: usize,
        nonpaged_peak: usize,
        nonpaged: usize,
        pagefile: usize,
        pagefile_peak: usize,
    }
    #[link(name = "kernel32")]
    unsafe extern "system" {
        fn GetCurrentProcess() -> *mut std::ffi::c_void;
        fn K32GetProcessMemoryInfo(
            process: *mut std::ffi::c_void,
            counters: *mut Counters,
            size: u32,
        ) -> i32;
    }
    let mut counters: Counters = unsafe { std::mem::zeroed() };
    counters.cb = std::mem::size_of::<Counters>() as u32;
    if unsafe { K32GetProcessMemoryInfo(GetCurrentProcess(), &mut counters, counters.cb) } == 0 {
        return Err("Memory measurement unavailable".into());
    }
    Ok(counters.working as u64)
}

#[cfg(target_os = "linux")]
fn resident_bytes() -> Result<u64, String> {
    let stat = std::fs::read_to_string("/proc/self/statm").map_err(|e| e.to_string())?;
    let pages = stat
        .split_whitespace()
        .nth(1)
        .and_then(|value| value.parse::<u64>().ok())
        .ok_or("Memory measurement unavailable")?;
    let page_size = unsafe { libc::sysconf(libc::_SC_PAGESIZE) };
    if page_size <= 0 {
        return Err("Memory page size unavailable".into());
    }
    Ok(pages.saturating_mul(page_size as u64))
}

#[cfg(all(test, target_os = "linux"))]
#[test]
fn native_process_uses_a_positive_page_aligned_resident_size() {
    let bytes = resident_bytes().unwrap();
    assert!(bytes > 0);
    assert_eq!(
        bytes % unsafe { libc::sysconf(libc::_SC_PAGESIZE) } as u64,
        0
    );
}
