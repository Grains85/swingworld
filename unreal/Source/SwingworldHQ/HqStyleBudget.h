#pragma once

// Temporal upscale budget for GPU-bound golf views. Use short windows of
// measured GPU time so one collection pause never reduces image quality.
struct FHqStyleBudget
{
	int Ceiling = 0;
	int Percentage = 0;
	int Frames = 0;
	int Over = 0;
	int Pressure = 0;
	int CoolFrames = 0;

	void Reset(int Maximum)
	{
		Ceiling = Percentage = Maximum;
		Frames = Over = Pressure = CoolFrames = 0;
	}

	bool Sample(float GpuMs, bool Active)
	{
		if (!Ceiling || !Active || !(GpuMs > 0.f && GpuMs < 100.f))
		{
			Frames = Over = Pressure = CoolFrames = 0;
			return false;
		}
		// Reserve about 3.5 ms for variation in GPU cost. A sustained
		// overload should settle early, but a single hitch cannot drop scale.
		if (GpuMs > 13.1f) ++Over;
		Pressure = GpuMs > 16.67f ? Pressure + 1 : 0;
		if (Pressure >= 12 && Percentage > 60)
		{
			Frames = Over = Pressure = CoolFrames = 0;
			Percentage = Percentage > 64 ? Percentage - 5 : 60;
			return true;
		}
		CoolFrames = GpuMs > 10.8f ? 0 : CoolFrames + 1;
		if (CoolFrames >= 240)
		{
			CoolFrames = 0;
			if (Percentage < Ceiling)
			{
				Percentage = Percentage + 2 < Ceiling ? Percentage + 2 : Ceiling;
				Frames = Over = 0;
				return true;
			}
		}
		if (++Frames < 40) return false;
		const int Previous = Percentage;
		if (Over >= 6 && Percentage > 60)
		{
			Percentage = Percentage > 64 ? Percentage - 5 : 60;
			CoolFrames = 0;
		}
		Frames = Over = 0;
		return Previous != Percentage;
	}
};
