package system

/*
#cgo CFLAGS: -x objective-c
#cgo LDFLAGS: -framework Cocoa
#import <Cocoa/Cocoa.h>

void setDockBadge(const char* label) {
    // Convert to NSString BEFORE dispatch to avoid race condition
    NSString *badgeLabel = label != NULL ? [NSString stringWithUTF8String:label] : @"";

    dispatch_async(dispatch_get_main_queue(), ^{
        @autoreleasepool {
            NSApplication *app = [NSApplication sharedApplication];
            if (app == nil) {
                NSLog(@"WailBrew: NSApplication not available for dock badge");
                return;
            }

            NSDockTile *dockTile = [app dockTile];
            if (dockTile == nil) {
                NSLog(@"WailBrew: DockTile not available");
                return;
            }

            [dockTile setBadgeLabel:badgeLabel];
            [dockTile display]; // Force refresh
        }
    });
}
*/
import "C"
import (
	"strconv"
	"unsafe"
)

// SetDockBadgeCount sets the macOS dock badge with a numeric count
// Pass 0 to clear the badge
func SetDockBadgeCount(count int) {
	label := ""
	if count > 0 {
		label = strconv.Itoa(count)
	}
	cLabel := C.CString(label)
	defer C.free(unsafe.Pointer(cLabel))
	C.setDockBadge(cLabel)
}
