#include "../../unreal/Source/SwingworldHQ/HqBallContact.h"
#include <algorithm>
#include <cassert>
#include <cmath>
#include <cstdio>

int main()
{
	constexpr double Radius = 2.135; // cm
	double Worst = 0;
	for (int Degrees = 0; Degrees < 360; ++Degrees)
	{
		const double A = Degrees * 3.141592653589793 / 180;
		for (int I = 0; I <= 300; ++I)
		{
			const double Slope = I / 100.;
			const auto Plane = [=](double X, double Z) { return Slope * (X * cos(A) + Z * sin(A)); };
			const double Exact = Radius * sqrt(1 + Slope * Slope);
			const double Y = HqBallContact::RestHeight(Radius, 0., Plane);
			Worst = std::max(Worst, std::abs(Y - Exact));
		}
	}
	assert(Worst < 0.075);
	// A ridge directly under the centre and a steep adjacent face.
	assert(HqBallContact::RestHeight(Radius, 0., [](double X, double) { return -std::abs(X); }) == Radius);
	const double Y = HqBallContact::RestHeight(Radius, 0., [](double X, double) { return std::max(0., 2 * X - 1.); });
	assert(std::abs(Y - (Radius * sqrt(5.) - 1.)) < 0.02);
	printf("108360 planes, worst contact error %.3f mm. Ridge and seam passed.\n", Worst * 10);
}
