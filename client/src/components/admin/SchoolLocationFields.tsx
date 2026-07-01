import { useEffect } from "react";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import {
  OTHER_DISTRICT,
  districtPickerItems,
  getDistrictsForState,
} from "@/lib/india-locations";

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
        <Select
          value={state}
          onValueChange={(value) => {
            onStateChange(value);
            onDistrictChange("");
            onCustomDistrictChange("");
          }}
        >
          <SelectTrigger id={`${idPrefix}state`} className={fieldClass}>
            <SelectValue placeholder="Select state" />
          </SelectTrigger>
          <SelectContent>
            {stateOptions.map((option) => (
              <SelectItem key={option.value} value={option.value}>
                {option.label}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
      </div>

      {state && hasDistrictList ? (
        <div className="space-y-1.5">
          <Label htmlFor={`${idPrefix}district`}>District *</Label>
          <Select value={district} onValueChange={onDistrictChange}>
            <SelectTrigger id={`${idPrefix}district`} className={fieldClass}>
              <SelectValue placeholder="Select district" />
            </SelectTrigger>
            <SelectContent>
              {districtItems.map((item) => (
                <SelectItem key={item.id} value={item.id}>
                  {item.label}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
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
