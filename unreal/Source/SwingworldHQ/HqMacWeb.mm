#include "CoreMinimal.h"
#if PLATFORM_MAC
#include <CoreGraphics/CGGeometry.h>
#include <objc/runtime.h>
#include <objc/message.h>
#include <dispatch/dispatch.h>
#include <string.h>

DEFINE_LOG_CATEGORY_STATIC(LogHqMacWeb, Log, All);

static bool GMacUpperOverlayVisible = true;
static double GMacUpperOverlayAlpha = 1.0;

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

static CGRect GetViewRect(id View, const char* Sel)
{
#if defined(__x86_64__)
	CGRect Rect = CGRectZero;
	((void(*)(CGRect*, id, SEL))objc_msgSend_stret)(&Rect, View, sel_registerName(Sel));
	return Rect;
#else
	return ((CGRect(*)(id, SEL))objc_msgSend)(View, sel_registerName(Sel));
#endif
}

static void SetViewFrame(id View, CGRect Rect)
{
	((void(*)(id, SEL, CGRect))objc_msgSend)(View, sel_registerName("setFrame:"), Rect);
}

// UE 5.9's SAppleWebBrowserWidget::UpdateFrameWithViewport divides Slate's point-sized
// viewport by backingScaleFactor a second time on Retina displays and adds titlebar height,
// shrinking WebViewContainer to a quarter-window box (e.g. 720x572 in a 1440x1080 window)
// on every tick. Subclassing the container instance to always match its superview's bounds
// keeps WKWebView full-window with zero flicker across resizes and fullscreen transitions.
static void HqContainerSetFrame(id Self, SEL Cmd, CGRect InFrame)
{
	id Super = Msg0(Self, "superview");
	CGRect Target = InFrame;
	if (Super)
	{
		const CGRect SuperBounds = GetViewRect(Super, "bounds");
		if (SuperBounds.size.width > 1.0 && SuperBounds.size.height > 1.0)
		{
			Target = SuperBounds;
		}
	}
	struct objc_super SuperInfo = { Self, class_getSuperclass(object_getClass(Self)) };
	((void(*)(struct objc_super*, SEL, CGRect))objc_msgSendSuper)(&SuperInfo, Cmd, Target);

	id Subs = Msg0(Self, "subviews");
	if (Subs)
	{
		const CGRect MyBounds = GetViewRect(Self, "bounds");
		const unsigned long Count = ((unsigned long(*)(id, SEL))objc_msgSend)(Subs, sel_registerName("count"));
		for (unsigned long I = 0; I < Count; I++)
		{
			id Sub = ((id(*)(id, SEL, unsigned long))objc_msgSend)(Subs, sel_registerName("objectAtIndex:"), I);
			if (Sub) SetViewFrame(Sub, MyBounds);
		}
	}
}

static Class GetOrCreateFullBoundsContainerClass(Class BaseCls)
{
	static Class GuardCls = Nil;
	if (!GuardCls && BaseCls)
	{
		const char* Name = "HqFullBoundsWebContainer";
		GuardCls = objc_getClass(Name);
		if (!GuardCls)
		{
			GuardCls = objc_allocateClassPair(BaseCls, Name, 0);
			if (GuardCls)
			{
				Method M = class_getInstanceMethod(BaseCls, sel_registerName("setFrame:"));
				const char* Types = M ? method_getTypeEncoding(M) : "v@:{CGRect={CGPoint=dd}{CGSize=dd}}";
				class_addMethod(GuardCls, sel_registerName("setFrame:"), (IMP)HqContainerSetFrame, Types);
				objc_registerClassPair(GuardCls);
			}
		}
	}
	return GuardCls;
}

static bool ViewTreeContainsWKWebView(id View)
{
	if (!View) return false;
	const char* ClsName = object_getClassName(View);
	if (ClsName && strstr(ClsName, "WKWebView") != nullptr) return true;
	id Subs = Msg0(View, "subviews");
	if (!Subs) return false;
	const unsigned long Count = ((unsigned long(*)(id, SEL))objc_msgSend)(Subs, sel_registerName("count"));
	for (unsigned long I = 0; I < Count; I++)
	{
		id Sub = ((id(*)(id, SEL, unsigned long))objc_msgSend)(Subs, sel_registerName("objectAtIndex:"), I);
		if (ViewTreeContainsWKWebView(Sub)) return true;
	}
	return false;
}

static void SyncUpperMetalOverlaySubviews(id ContentView, bool bVisible, double Alpha)
{
	if (!ContentView) return;
	const CGRect ContentBounds = GetViewRect(ContentView, "bounds");
	id Subs = Msg0(ContentView, "subviews");
	if (!Subs) return;
	const unsigned long Count = ((unsigned long(*)(id, SEL))objc_msgSend)(Subs, sel_registerName("count"));
	for (unsigned long I = 0; I < Count; I++)
	{
		id Sub = ((id(*)(id, SEL, unsigned long))objc_msgSend)(Subs, sel_registerName("objectAtIndex:"), I);
		if (!Sub) continue;
		const char* ClsName = object_getClassName(Sub);
		// UE 5.9's FMetalViewport::CreateNativeLayer creates a child FMetalView above WKWebView
		// for Slate layers above the browser. SlateRHIRenderer does not clear that layer to
		// transparent on non-PerPixel windows, so its un-cleared Metal drawable covers WKWebView
		// with solid black. Keep it visible only while our Slate splash is active, and hide it
		// once the splash is dismissed so WKWebView + the base 3D FMetalView render cleanly.
		if (ClsName && strstr(ClsName, "FMetalView") != nullptr)
		{
			((void(*)(id, SEL, signed char))objc_msgSend)(Sub, sel_registerName("setHidden:"), bVisible ? 0 : 1);
			((void(*)(id, SEL, double))objc_msgSend)(Sub, sel_registerName("setAlphaValue:"), bVisible ? Alpha : 0.0);
		}
		else if (ViewTreeContainsWKWebView(Sub))
		{
			if (ClsName && strcmp(ClsName, "NSView") == 0)
			{
				Class GuardCls = GetOrCreateFullBoundsContainerClass(object_getClass(Sub));
				if (GuardCls) object_setClass(Sub, GuardCls);
			}
			((void(*)(id, SEL, signed char))objc_msgSend)(Sub, sel_registerName("setHidden:"), 0);
			((void(*)(id, SEL, double))objc_msgSend)(Sub, sel_registerName("setAlphaValue:"), 1.0);
			if (ContentBounds.size.width > 1.0 && ContentBounds.size.height > 1.0)
			{
				SetViewFrame(Sub, ContentBounds);
			}
		}
	}
}

static bool ApplyConfigToWebViews(id View, double ScaleFactor, double* OutWidthPts, double* OutZoom)
{
	if (!View) return false;
	bool bFound = false;
	const char* ClsName = object_getClassName(View);
	if (ClsName && strstr(ClsName, "WKWebView") != nullptr)
	{
		((void(*)(id, SEL, id, id))objc_msgSend)(View, sel_registerName("setValue:forKey:"), MakeNSBool(false), MakeNSString("drawsBackground"));
		((void(*)(id, SEL, signed char))objc_msgSend)(View, sel_registerName("setHidden:"), 0);
		((void(*)(id, SEL, double))objc_msgSend)(View, sel_registerName("setAlphaValue:"), 1.0);
		SEL SetZoomSel = sel_registerName("setPageZoom:");
		if (((signed char(*)(id, SEL, SEL))objc_msgSend)(View, sel_registerName("respondsToSelector:"), SetZoomSel))
		{
			const CGRect Bounds = GetViewRect(View, "bounds");
			const double WidthPts = Bounds.size.width;
			// Now that WebViewContainer fills ContentView.bounds in full points (e.g. 1440x1080
			// windowed, 1728x1084 fullscreen, 1920x1080 projector), keep crisp 1:1 pageZoom=1.0
			// unless the window is very narrow (< 1200pt).
			double TargetZoom = 1.0;
			if (WidthPts > 100.0 && WidthPts < 1200.0)
			{
				TargetZoom = FMath::Clamp(WidthPts / 1280.0, 0.5, 1.0);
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

static void LogViewTree(id View, int Depth, const char* Tag)
{
	if (!View || Depth > 3) return;
	const char* ClsName = object_getClassName(View);
	const CGRect Frame = GetViewRect(View, "frame");
	const signed char bHidden = ((signed char(*)(id, SEL))objc_msgSend)(View, sel_registerName("isHidden"));
	const double Alpha = ((double(*)(id, SEL))objc_msgSend)(View, sel_registerName("alphaValue"));
	id Layer = Msg0(View, "layer");
	int LayerOpaque = -1;
	if (Layer)
	{
		LayerOpaque = ((signed char(*)(id, SEL))objc_msgSend)(Layer, sel_registerName("isOpaque")) ? 1 : 0;
	}
	UE_LOG(LogHqMacWeb, Display, TEXT("[%s] depth=%d class=%s frame=(%.0f,%.0f,%.0fx%.0f) hidden=%d alpha=%.2f layerOpaque=%d"),
		UTF8_TO_TCHAR(Tag), Depth, UTF8_TO_TCHAR(ClsName ? ClsName : "?"),
		Frame.origin.x, Frame.origin.y, Frame.size.width, Frame.size.height,
		bHidden ? 1 : 0, Alpha, LayerOpaque);
	id Subs = Msg0(View, "subviews");
	if (!Subs) return;
	const unsigned long Count = ((unsigned long(*)(id, SEL))objc_msgSend)(Subs, sel_registerName("count"));
	for (unsigned long I = 0; I < Count; I++)
	{
		id Sub = ((id(*)(id, SEL, unsigned long))objc_msgSend)(Subs, sel_registerName("objectAtIndex:"), I);
		LogViewTree(Sub, Depth + 1, Tag);
	}
}

void HqSetMacUpperOverlayVisibility(bool bVisible, float Alpha)
{
	GMacUpperOverlayVisible = bVisible;
	GMacUpperOverlayAlpha = FMath::Clamp((double)Alpha, 0.0, 1.0);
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
			id Content = Msg0(Win, "contentView");
			SyncUpperMetalOverlaySubviews(Content, GMacUpperOverlayVisible, GMacUpperOverlayAlpha);
		}
	};
	if (pthread_main_np()) Work();
	else dispatch_sync(dispatch_get_main_queue(), Work);
}

void HqLogMacViewHierarchy(const char* Tag)
{
	const char* SafeTag = Tag ? Tag : "ViewTree";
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
			id Content = Msg0(Win, "contentView");
			if (Content && ViewTreeContainsWKWebView(Content))
			{
				LogViewTree(Content, 0, SafeTag);
			}
		}
	};
	if (pthread_main_np()) Work();
	else dispatch_sync(dispatch_get_main_queue(), Work);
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
			SyncUpperMetalOverlaySubviews(Content, GMacUpperOverlayVisible, GMacUpperOverlayAlpha);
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
			id Content = Msg0(Win, "contentView");
			SyncUpperMetalOverlaySubviews(Content, GMacUpperOverlayVisible, GMacUpperOverlayAlpha);
			bToggled = true;
		}
	};
	if (pthread_main_np()) Work();
	else dispatch_sync(dispatch_get_main_queue(), Work);
	return bToggled;
}
#else
void HqSetMacUpperOverlayVisibility(bool bVisible, float Alpha) {}
void HqLogMacViewHierarchy(const char* Tag) {}
bool HqConfigureMacWebView(double* OutWidthPts, double* OutZoom)
{
	if (OutWidthPts) *OutWidthPts = 0.0;
	if (OutZoom) *OutZoom = 1.0;
	return true;
}
bool HqEnableMacWebTransparency() { return true; }
bool HqToggleMacFullscreen() { return false; }
#endif
