#include "CoreMinimal.h"
#if PLATFORM_MAC
#include <CoreGraphics/CGGeometry.h>
#include <objc/runtime.h>
#include <objc/message.h>
#include <dispatch/dispatch.h>
#include <string.h>

static id Msg0(id Obj, const char* Sel)
{
	return ((id(*)(id, SEL))objc_msgSend)(Obj, sel_registerName(Sel));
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

static CGRect GetViewBounds(id View)
{
#if defined(__x86_64__)
	CGRect Rect = CGRectZero;
	((void(*)(CGRect*, id, SEL))objc_msgSend_stret)(&Rect, View, sel_registerName("bounds"));
	return Rect;
#else
	return ((CGRect(*)(id, SEL))objc_msgSend)(View, sel_registerName("bounds"));
#endif
}

static bool ApplyConfigToWebViews(id View, double ScaleFactor, double* OutWidthPts, double* OutZoom)
{
	if (!View) return false;
	bool bFound = false;
	const char* ClsName = object_getClassName(View);
	if (ClsName && strstr(ClsName, "WKWebView") != nullptr)
	{
		((void(*)(id, SEL, id, id))objc_msgSend)(View, sel_registerName("setValue:forKey:"), MakeNSBool(false), MakeNSString("drawsBackground"));
		SEL SetZoomSel = sel_registerName("setPageZoom:");
		if (((signed char(*)(id, SEL, SEL))objc_msgSend)(View, sel_registerName("respondsToSelector:"), SetZoomSel))
		{
			const CGRect Bounds = GetViewBounds(View);
			const double WidthPts = Bounds.size.width;
			double TargetZoom = 1.0;
			if (ScaleFactor > 1.01 && WidthPts > 100.0 && WidthPts < 1280.0)
			{
				const double TargetCssW = FMath::Min(1920.0, WidthPts * ScaleFactor);
				TargetZoom = FMath::Clamp(WidthPts / TargetCssW, 1.0 / ScaleFactor, 1.0);
			}
			const double CurZoom = ((double(*)(id, SEL))objc_msgSend)(View, sel_registerName("pageZoom"));
			if (FMath::Abs(CurZoom - TargetZoom) > 0.005)
			{
				((void(*)(id, SEL, double))objc_msgSend)(View, SetZoomSel, TargetZoom);
			}
			if (OutWidthPts) *OutWidthPts = WidthPts;
			if (OutZoom) *OutZoom = TargetZoom;
		}
		bFound = true;
	}
	id Subs = Msg0(View, "subviews");
	if (Subs)
	{
		const unsigned long Count = ((unsigned long(*)(id, SEL))objc_msgSend)(Subs, sel_registerName("count"));
		for (unsigned long I = 0; I < Count; I++)
		{
			id Sub = ((id(*)(id, SEL, unsigned long))objc_msgSend)(Subs, sel_registerName("objectAtIndex:"), I);
			if (ApplyConfigToWebViews(Sub, ScaleFactor, OutWidthPts, OutZoom)) bFound = true;
		}
	}
	return bFound;
}

bool HqConfigureMacWebView(double* OutWidthPts, double* OutZoom)
{
	__block bool bFound = false;
	__block double WidthPts = 0.0;
	__block double Zoom = 1.0;
	dispatch_block_t Work = ^{
		id AppCls = (id)objc_getClass("NSApplication");
		id App = AppCls ? Msg0(AppCls, "sharedApplication") : nil;
		id Wins = App ? Msg0(App, "windows") : nil;
		if (!Wins) return;
		const unsigned long Count = ((unsigned long(*)(id, SEL))objc_msgSend)(Wins, sel_registerName("count"));
		for (unsigned long I = 0; I < Count; I++)
		{
			id Win = ((id(*)(id, SEL, unsigned long))objc_msgSend)(Wins, sel_registerName("objectAtIndex:"), I);
			if (!Win) continue;
			const double ScaleFactor = ((double(*)(id, SEL))objc_msgSend)(Win, sel_registerName("backingScaleFactor"));
			id Content = Msg0(Win, "contentView");
			if (ApplyConfigToWebViews(Content, ScaleFactor > 0.0 ? ScaleFactor : 1.0, &WidthPts, &Zoom)) bFound = true;
		}
	};
	if (pthread_main_np()) Work();
	else dispatch_sync(dispatch_get_main_queue(), Work);
	if (OutWidthPts) *OutWidthPts = WidthPts;
	if (OutZoom) *OutZoom = Zoom;
	return bFound;
}

bool HqEnableMacWebTransparency()
{
	return HqConfigureMacWebView(nullptr, nullptr);
}

bool HqToggleMacFullscreen()
{
	__block bool bToggled = false;
	dispatch_block_t Work = ^{
		id AppCls = (id)objc_getClass("NSApplication");
		id App = AppCls ? Msg0(AppCls, "sharedApplication") : nil;
		id Win = App ? Msg0(App, "keyWindow") : nil;
		if (!Win && App) Win = Msg0(App, "mainWindow");
		if (!Win && App)
		{
			id Wins = Msg0(App, "windows");
			if (Wins && ((unsigned long(*)(id, SEL))objc_msgSend)(Wins, sel_registerName("count")) > 0)
			{
				Win = ((id(*)(id, SEL, unsigned long))objc_msgSend)(Wins, sel_registerName("objectAtIndex:"), 0);
			}
		}
		if (Win)
		{
			((void(*)(id, SEL, id))objc_msgSend)(Win, sel_registerName("toggleFullScreen:"), nil);
			bToggled = true;
		}
	};
	if (pthread_main_np()) Work();
	else dispatch_sync(dispatch_get_main_queue(), Work);
	return bToggled;
}
#else
bool HqConfigureMacWebView(double* OutWidthPts, double* OutZoom)
{
	if (OutWidthPts) *OutWidthPts = 0.0;
	if (OutZoom) *OutZoom = 1.0;
	return true;
}
bool HqEnableMacWebTransparency() { return true; }
bool HqToggleMacFullscreen() { return false; }
#endif
