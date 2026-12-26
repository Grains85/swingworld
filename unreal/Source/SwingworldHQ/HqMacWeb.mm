#include "CoreMinimal.h"
#if PLATFORM_MAC
#include <objc/runtime.h>
#include <objc/message.h>
#include <dispatch/dispatch.h>
#include <string.h>

static id Msg0(id Obj, const char* Sel)
{
	return ((id(*)(id, SEL))objc_msgSend)(Obj, sel_registerName(Sel));
}

static id Msg1(id Obj, const char* Sel, id Arg)
{
	return ((id(*)(id, SEL, id))objc_msgSend)(Obj, sel_registerName(Sel), Arg);
}

static id MakeNSString(const char* Str)
{
	id Cls = (id)objc_getClass("NSString");
	return ((id(*)(id, SEL, const char*))objc_msgSend)(Cls, sel_registerName("stringWithUTF8String:"), Str);
}

static id MakeNSBool(bool Val)
{
	id Cls = (id)objc_getClass("NSNumber");
	return ((id(*)(id, SEL, signed char))objc_msgSend)(Cls, sel_registerName("numberWithBool:"), Val ? 1 : 0);
}

static bool ApplyClearToWebViews(id View)
{
	if (!View) return false;
	bool bFound = false;
	const char* ClsName = object_getClassName(View);
	if (ClsName && strstr(ClsName, "WKWebView") != nullptr)
	{
		((void(*)(id, SEL, id, id))objc_msgSend)(View, sel_registerName("setValue:forKey:"), MakeNSBool(false), MakeNSString("drawsBackground"));
		bFound = true;
	}
	id Subs = Msg0(View, "subviews");
	if (Subs)
	{
		const unsigned long Count = ((unsigned long(*)(id, SEL))objc_msgSend)(Subs, sel_registerName("count"));
		for (unsigned long I = 0; I < Count; I++)
		{
			id Sub = ((id(*)(id, SEL, unsigned long))objc_msgSend)(Subs, sel_registerName("objectAtIndex:"), I);
			if (ApplyClearToWebViews(Sub)) bFound = true;
		}
	}
	return bFound;
}

bool HqEnableMacWebTransparency()
{
	__block bool bFound = false;
	dispatch_block_t Work = ^{
		id AppCls = (id)objc_getClass("NSApplication");
		id App = AppCls ? Msg0(AppCls, "sharedApplication") : nil;
		id Wins = App ? Msg0(App, "windows") : nil;
		if (!Wins) return;
		const unsigned long Count = ((unsigned long(*)(id, SEL))objc_msgSend)(Wins, sel_registerName("count"));
		for (unsigned long I = 0; I < Count; I++)
		{
			id Win = ((id(*)(id, SEL, unsigned long))objc_msgSend)(Wins, sel_registerName("objectAtIndex:"), I);
			id Content = Win ? Msg0(Win, "contentView") : nil;
			if (ApplyClearToWebViews(Content)) bFound = true;
		}
	};
	if (pthread_main_np()) Work();
	else dispatch_sync(dispatch_get_main_queue(), Work);
	return bFound;
}
#else
bool HqEnableMacWebTransparency() { return true; }
#endif
