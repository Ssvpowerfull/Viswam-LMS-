import { useEffect } from "react";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  OTHER_DISTRICT,
  districtPickerItems,
  getDistrictsForState,
} from "@/lib/india-locations";
import { cn } from "@/lib/utils";

type StateOption = { value: string; label: string };

type Props = {
  state: string;
  onStateChange: (value: string) => void;
  district: string;
  onDistrictChange: (value: string) => void;
  customDistrict: string;
  onCustomDistrictChange: (value: string) => void;
  city: string;
  onCityChange: (value: string) => void;
  stateOptions: StateOption[];
  fieldClass?: string;
  idPrefix?: string;
  /** Scroll target when location validation fails (desktop school form). */
  anchorId?: string;
};

const selectClass =
  "flex h-8 sm:h-9 lg:h-10 w-full items-center rounded-md border border-input bg-background px-2 sm:px-3 py-2 text-xs sm:text-sm ring-offset-background focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2";

export function SchoolLocationFields({
  state,
  onStateChange,
  district,
  onDistrictChange,
  customDistrict,
  onCustomDistrictChange,
  city,
  onCityChange,
  stateOptions,
  fieldClass = "",
  idPrefix = "",
  anchorId,
}: Props) {
  const districtItems = districtPickerItems(state);
  const hasDistrictList = districtItems.length > 0;
  const showCustomDistrict =
    district === OTHER_DISTRICT || (!hasDistrictList && !!state);

  useEffect(() => {
    if (!state || !district || district === OTHER_DISTRICT) return;
    const list = getDistrictsForState(state);
    if (list.length && !list.includes(district)) {
      onDistrictChange("");
    }
  }, [state, district, onDistrictChange]);

  return (
    <>
      <div id={anchorId} className="space-y-1.5">
        <Label htmlFor={`${idPrefix}state`}>State *</Label>
        <select
          id={`${idPrefix}state`}
          value={state}
          onChange={(e) => {
            const value = e.target.value;
            onStateChange(value);
            onDistrictChange("");
            onCustomDistrictChange("");
          }}
          className={cn(selectClass, fieldClass)}
        >
          <option value="">Select state</option>
          {stateOptions.map((option) => (
            <option key={option.value} value={option.value}>
              {option.label}
            </option>
          ))}
        </select>
      </div>

      {state && hasDistrictList ? (
        <div className="space-y-1.5">
          <Label htmlFor={`${idPrefix}district`}>District *</Label>
          <select
            id={`${idPrefix}district`}
            value={district}
            onChange={(e) => onDistrictChange(e.target.value)}
            className={cn(selectClass, fieldClass)}
          >
            <option value="">Select district</option>
            {districtItems.map((item) => (
              <option key={item.id} value={item.id}>
                {item.label}
              </option>
            ))}
          </select>
        </div>
      ) : null}

      {showCustomDistrict ? (
        <div className="space-y-1.5">
          <Label htmlFor={`${idPrefix}custom-district`}>
            {hasDistrictList ? "District name *" : "District *"}
          </Label>
          <Input
            id={`${idPrefix}custom-district`}
            value={customDistrict}
            onChange={(e) => onCustomDistrictChange(e.target.value)}
            placeholder="Enter district name"
            className={fieldClass}
          />
        </div>
      ) : null}

      <div className="space-y-1.5">
        <Label htmlFor={`${idPrefix}city`}>City *</Label>
        <Input
          id={`${idPrefix}city`}
          value={city}
          onChange={(e) => onCityChange(e.target.value)}
          placeholder="e.g. Hyderabad"
          className={fieldClass}
        />
      </div>
    </>
  );
}
