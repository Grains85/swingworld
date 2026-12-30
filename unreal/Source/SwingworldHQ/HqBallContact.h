#pragma once

// Evaluate the lower hemisphere against the actual triangle mesh. At an
// edge a centre slope alone misses contact on the neighbouring triangle.
// Offsets, returned heights and radius share a unit. Render queries only.
namespace HqBallContact
{
	template<typename HeightAt>
	double RestHeight(double Radius, double Ground, HeightAt Height)
	{
		double Best = Ground + Radius;
		// Precomputed sin/cos pairs across the hemisphere, denser near its
		// pole for shallow slopes. Avoid trig in the render tick.
		constexpr double Rings[][2] = {
			{0.130526,0.991445}, {0.258819,0.965926}, {0.382683,0.923880},
			{0.500000,0.866025}, {0.608761,0.793353}, {0.707107,0.707107},
			{0.793353,0.608761}, {0.866025,0.500000}, {0.923880,0.382683},
			{0.965926,0.258819}, {0.991445,0.130526}
		};
		for (const auto& Ring : Rings)
		{
			double X = Ring[0] * Radius, Z = 0;
			for (int Step = 0; Step < 24; ++Step)
			{
				const double Candidate = Height(X, Z) + Ring[1] * Radius;
				if (Candidate > Best) Best = Candidate;
				const double NextX = 0.965925826 * X - 0.258819045 * Z;
				Z = 0.258819045 * X + 0.965925826 * Z;
				X = NextX;
			}
		}
		return Best;
	}
}
