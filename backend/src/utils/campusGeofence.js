// KLS Gogte Institute of Technology campus boundary
// Coordinates are in [longitude, latitude] format.

const campusBoundary = [
    [74.48877273919065, 15.8165241760541],
    [74.48809248261253, 15.81664500201709],
    [74.48797168140257, 15.81618183552177],
    [74.48557623647963, 15.81585575807674],
    [74.48573998352569, 15.81389348164332],
    [74.48690168350285, 15.81392424822372],
    [74.48687880317624, 15.81431972108747],
    [74.48770948469964, 15.81449586288893],
    [74.48792716328498, 15.81440113537546],
    [74.48801161538218, 15.81451497539263],
    [74.48811680997146, 15.81443126283743],
    [74.48859945475233, 15.81445971552527],
    [74.48857273961991, 15.81467326592277],
    [74.48872962033373, 15.81469066999368],
    [74.48869172637156, 15.81499555590228],
    [74.48912353910251, 15.81508382865082],
    [74.48918732093195, 15.81601636990059],
    [74.4887506532494, 15.81606324986544],
    [74.48887501065974, 15.81649486636695],
    [74.48877273919065, 15.8165241760541],
];

// Check whether a GPS point is inside the campus boundary
export const isInsideCampus = (latitude, longitude) => {
    if (
        typeof latitude !== "number" ||
        typeof longitude !== "number" ||
        !Number.isFinite(latitude) ||
        !Number.isFinite(longitude) ||
        latitude < -90 ||
        latitude > 90 ||
        longitude < -180 ||
        longitude > 180
    ) {
        return false;
    }

    let inside = false;

    const x = longitude;
    const y = latitude;

    for (
        let i = 0, j = campusBoundary.length - 1;
        i < campusBoundary.length;
        j = i++
    ) {
        const [xi, yi] = campusBoundary[i];
        const [xj, yj] = campusBoundary[j];

        const intersects =
            (yi > y) !== (yj > y) &&
            x < ((xj - xi) * (y - yi)) / (yj - yi) + xi;

        if (intersects) {
            inside = !inside;
        }
    }

    return inside;
};